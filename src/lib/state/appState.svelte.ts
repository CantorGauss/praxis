import type {
  AppSettings,
  AvatarVariant,
  Connection,
  ConnectionTarget,
  Conversation,
  EmotionalReaction,
  EmotionalState,
  GoalVerdict,
  Message,
  MemoryCategory,
  MessageReaction,
  Persona,
  SceneObjective,
} from "../types";
import { DEFAULT_SETTINGS, USER_ADDRESSEE } from "../types";
import {
  connectionRepo,
  conversationRepo,
  emotionRepo,
  messageRepo,
  participantRepo,
  presenceRepo,
  personaRepo,
  profileRepo,
  avatarRepo,
  settingsRepo,
  type ConnectionInput,
} from "../services/repositories";
import {
  buildRequestBody,
  cancelStream,
  forgetApiKey,
  listModels,
  streamChat,
  testConnection,
  type ModelInfo,
} from "../services/llmClient";
import { buildTemporalContext } from "../services/temporal";
import { applyDecay, neutralState } from "../services/emotion";
import { assemblePrompt, type SceneInput } from "../services/promptAssembler";
import { knowledgeFor, type PresenceSpan } from "../services/presence";
import {
  memoryNeedsMigration,
  needsMemoryUpdate,
  rebuildMemory,
  uncoveredMessages,
  updateMemory,
  KEEP_RECENT_MESSAGES,
  MAX_MEMORY_BATCH,
} from "../services/memoryService";
import {
  addUserFact,
  editFact,
  factsKnownBy,
  memoryDigest,
  removeFact,
  rewindMemory,
  setFactPinned,
} from "../services/memory";
import {
  cleanSpeakerReply,
  clampAutoRounds,
  describeAddressing,
  describeAutonomousTurn,
  describeLastTurn,
  describeOwnEntrance,
  describeSceneEvent,
  detectAddressee,
  planContinuation,
  planSpeakers,
  renderTranscript,
  speakerStopSequences,
  MAX_CONSECUTIVE_AI_TURNS,
  type Participant,
  type SpeakerPlan,
} from "../services/scene";
import { promptPack } from "../i18n/prompts";
import { setUiLocale, t } from "../i18n/ui.svelte";
import {
  translateLorebook,
  translateSheet,
  type LoreTranslation,
  type TranslatedSheet,
  type TranslationInput,
} from "../services/translation";
import { chooseSpeakers } from "../services/director";
import { detectStagnation, linesSinceNarration } from "../services/stagnation";
import { inventSceneTwist, TWIST_COOLDOWN_LINES } from "../services/twist";
import {
  activeObjective,
  inventObjectives,
  MAX_OBJECTIVE_CHARS,
  mergeObjectives,
  missingObjectives,
} from "../services/objectives";
import type { TwistTheme } from "../i18n/prompts";
import {
  judgeObjectives,
  MIN_LINES_FOR_REVIEW,
  sceneStats,
  writeReview,
  type JudgedGoal,
  type SceneReview,
} from "../services/review";
import { assessEmotionalReaction, knownContextFor } from "../services/emotionAnalysis";
import { newId } from "../services/db";
import {
  effectiveMaxOutputTokens,
  resolveContextBudget,
  type ContextBudget,
} from "../services/inference";
import { createRevealer, REVEAL_CHARS_PER_SECOND, type Revealer } from "../services/reveal";
import { countAsides, limitGestures, publicText } from "../services/messageFormat";
import { analyzeInteraction, collectProposals, coordinationContext } from "../services/coordination";

export type View = "chat" | "new-chat" | "personas" | "settings";

/** Probabilité d'inviter un personnage à l'aparté, à chaque réplique de groupe. */
const ASIDE_NUDGE_CHANCE = 0.18;
/** Répliques récentes sans aparté exigées avant une nouvelle invitation. */
const ASIDE_NUDGE_SPACING = 6;

/**
 * Où en est le tour de parole. Une conversation à voix haute a des silences
 * qui veulent dire « à vous » et d'autres qui veulent dire « pas encore » :
 * l'interface doit pouvoir les distinguer sans deviner.
 */
export type TurnPhase =
  | "idle"
  | "speaking"
  | "directing"
  | "compressing"
  | "wrapping";

/** Ce sur quoi porte un verdict : s'il change, le verdict est caduc. */
function goalsKey(goals: readonly JudgedGoal[]): string {
  return JSON.stringify(goals.map((g) => [g.personaId, g.goal, g.secret]));
}

class AppState {
  loaded = $state(false);
  view = $state<View>("chat");
  settings = $state<AppSettings>({ ...DEFAULT_SETTINGS });

  personas = $state<Persona[]>([]);
  conversations = $state<Conversation[]>([]);
  private personaIndex = $derived(
    new Map(this.personas.map((persona) => [persona.id, persona])),
  );
  private conversationIndex = $derived(
    new Map(this.conversations.map((conversation) => [conversation.id, conversation])),
  );
  /** Serveurs configurés ; la bascule de l'un à l'autre est immédiate. */
  connections = $state<Connection[]>([]);
  /** Modèles annoncés par la connexion active, et par elle seule. */
  models = $state<ModelInfo[]>([]);
  connected = $state<boolean | null>(null);

  currentConversationId = $state<string | null>(null);
  messages = $state<Message[]>([]);

  /** Scène courante : identifiants des personnages, dans l'ordre de parole. */
  participantIds = $state<string[]>([]);
  /** Composition de chaque conversation, pour la barre latérale. */
  participantsByConversation = $state<Record<string, string[]>>({});
  /** Périodes de présence de la scène courante : qui a vu quoi. */
  private presenceSpans: PresenceSpan[] = [];

  /** État émotionnel et avatars par persona : chaque personnage a les siens. */
  emotionalStates = $state<Record<string, EmotionalState>>({});
  /** Dernière réaction immédiate, utilisée pendant et après la réplique. */
  emotionalReactions = $state<Record<string, EmotionalReaction | null>>({});
  avatarVariantsByPersona = $state<Record<string, AvatarVariant[]>>({});

  streaming = $state(false);
  streamingContent = $state("");
  /** Personnage en train d'écrire, et ceux qui attendent leur tour. */
  streamingPersonaId = $state<string | null>(null);
  pendingSpeakerIds = $state<string[]>([]);
  private streamRequestId: string | null = null;
  /** Réplique en cours d'affichage, que l'utilisateur peut faire apparaître d'un coup. */
  private activeReveal: Revealer | null = null;
  private turnAborted = false;
  private sceneSettled = false;
  private interactionAttempts = new Set<string>();

  get proposals() {
    return collectProposals(this.messages);
  }

  private get coordination(): string {
    return this.coordinationFrom(this.messages);
  }

  /** Propositions en cours, telles qu'un personnage a pu les entendre. */
  private coordinationFrom(messages: Message[]): string {
    return coordinationContext(messages, [
      ...this.roster, { id: USER_ADDRESSEE, name: this.userName },
    ], this.pack);
  }

  /** Destinataire imposé depuis la zone de saisie ; null = laisser le directeur choisir. */
  composerTargetId = $state<string | null>(null);
  /** Panneau latéral listant les personnages présents et disponibles. */
  castPanelOpen = $state(false);

  /**
   * Dernier échec de résumé : nombre de messages non couverts à ce moment-là.
   * Sans cela, un résumé qui échoue est retenté à *chaque* réplique — et
   * chaque tentative bloque le serveur jusqu'à son délai d'expiration.
   */
  private summaryRetryFloor = new Map<string, number>();

  /** Vrai pendant que le metteur en scène choisit qui parle. */
  directing = $state(false);
  /** L'auteur écrit les objectifs secrets des personnages. */
  plotting = $state(false);
  /**
   * Dernière demande d'objectifs restée sans réponse utilisable, par
   * conversation : on ne la relance pas à chaque réplique pour la même distribution.
   */
  private objectiveAttempts = new Map<string, string>();

  /** Taille estimée du dernier prompt envoyé, pour diagnostiquer la lenteur. */
  lastPromptTokens = $state<number | null>(null);
  /** Fenêtre réellement annoncée par le profil du modèle pour ce prompt. */
  lastPromptContextTokens = $state<number | null>(null);
  /** Place réellement gardée pour la réponse du dernier personnage. */
  lastReplyTokenBudget = $state<number | null>(null);
  /** Mise à jour de la mémoire de scène actuellement exécutée par le modèle. */
  summarizing = $state(false);
  summaryPendingMessages = $state(0);
  /** Englobe préparation, compression, génération et tours automatiques. */
  turnInProgress = $state(false);

  /**
   * Message écrit alors que la parole n'était pas encore revenue. On ne jette
   * jamais ce que l'utilisateur a tapé : il part dès la fin du tour.
   */
  queuedMessage = $state<{ text: string; mode: "speech" | "scene" } | null>(null);

  /**
   * Entrées et sorties demandées pendant qu'un personnage parle. Elles sont
   * jouées dès que le verrou du tour est libéré, au lieu d'être ignorées.
   */
  pendingSceneActions = $state<
    Array<
      | {
          kind: "enter" | "leave";
          personaId: string;
          description: string;
          react: boolean;
        }
      | { kind: "twist"; theme: TwistTheme }
    >
  >([]);
  private flushingSceneAction = false;

  /**
   * Vrai quand les personnages se parlent entre eux plutôt que de répondre à
   * l'utilisateur. Ces tours-là ne lui sont pas dus : il peut les interrompre,
   * alors qu'une réponse à son propre message doit aller à son terme.
   */
  autonomousTurn = $state(false);

  /** Reprise automatique de la scène après un silence de l'utilisateur. */
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Instant auquel les personnages reprendront la parole seuls, s'il y a lieu. */
  idleResumeAt = $state<number | null>(null);
  /**
   * Mise en pause de la vie autonome de la scène : ni reprise après silence,
   * ni tours enchaînés. Les personnages n'ouvrent la bouche que sur demande.
   */
  idlePaused = $state(false);
  /** L'utilisateur laisse explicitement les personnages échanger sans limite de tours. */
  userSilent = $state(false);

  /** Le rideau est baissé : la critique et les Molières sont à l'écran. */
  curtainCallOpen = $state(false);
  /** La pause posée par le rideau, levée avec lui ; une pause choisie reste. */
  private curtainPausedScene = false;
  /** Une reprise après silence était programmée au baisser du rideau. */
  private curtainHeldIdleTimer = false;
  /**
   * Critique du lendemain, par conversation, le temps de la session.
   * `lineCount` : nombre de répliques au moment de l'écrire — la scène qui a
   * avancé depuis mérite une nouvelle critique.
   */
  reviews = $state<
    Record<
      string,
      { status: "loading" | "ready" | "failed"; review: SceneReview | null; lineCount: number }
    >
  >({});
  /**
   * Verdict sur les objectifs secrets, par conversation, le temps de la session.
   * `lineCount` et `goalsKey` : la scène et les objectifs au moment du jugement
   * — si l'un ou l'autre a changé, le verdict est à rendre de nouveau.
   */
  verdicts = $state<
    Record<
      string,
      {
        status: "loading" | "ready" | "failed";
        verdicts: GoalVerdict[];
        lineCount: number;
        goalsKey: string;
      }
    >
  >({});
  /** Jugement en cours par conversation : le critique l'attend pour ne pas le contredire. */
  private verdictJobs = new Map<string, Promise<void>>();

  temperatureOverride = $state<number | null>(null);
  errorBanner = $state<string | null>(null);
  notice = $state<string | null>(null);

  get currentConversation(): Conversation | null {
    return this.conversationById(this.currentConversationId);
  }

  personaById(id: string | null | undefined): Persona | null {
    return id ? (this.personaIndex.get(id) ?? null) : null;
  }

  conversationById(id: string | null | undefined): Conversation | null {
    return id ? (this.conversationIndex.get(id) ?? null) : null;
  }

  /** Persona principale : en-tête, réglages par défaut, avatar de la liste. */
  get activePersona(): Persona | null {
    const conv = this.currentConversation;
    const id = conv?.personaId ?? this.settings.defaultPersonaId;
    return (
      this.personaById(id) ??
      (this.personas.length ? this.personas[0] : null)
    );
  }

  /**
   * Personnages de la scène courante, dans l'ordre de parole. Vide tant
   * qu'aucun salon n'est ouvert : personne n'est en scène par défaut.
   */
  get participants(): Persona[] {
    if (!this.currentConversationId) return [];
    return this.participantIds
      .map((id) => this.personaById(id))
      .filter((p): p is Persona => Boolean(p));
  }

  get isGroupConversation(): boolean {
    return this.participants.length > 1;
  }

  /**
   * Connexion employée par toutes les requêtes. Le réglage prime ; à défaut —
   * connexion supprimée, réglage jamais écrit — la première configurée sert,
   * plutôt que de laisser l'application sans serveur.
   */
  get activeConnection(): Connection | null {
    const chosen = this.settings.activeConnectionId;
    return (
      this.connections.find((c) => c.id === chosen) ?? this.connections[0] ?? null
    );
  }

  /** Cible de requête, ou null si aucune connexion n'est configurée. */
  private get target(): ConnectionTarget | null {
    return this.activeConnection;
  }

  /**
   * Modèle utilisé. Le choix explicite prime toujours, y compris quand le
   * serveur ne le liste pas : retomber en silence sur le premier de la liste
   * ferait parler un autre modèle que celui affiché. À défaut de choix, le
   * premier exposé suffit — c'est le cas d'un serveur local qui n'en sert qu'un.
   */
  get activeModelId(): string | null {
    return this.activeConnection?.selectedModelId ?? this.models[0]?.id ?? null;
  }

  /**
   * Vrai quand le modèle choisi ne figure plus parmi ceux annoncés : renommé,
   * déchargé, ou passerelle changée. La requête part quand même, mais l'écran
   * doit le dire plutôt que de laisser deviner l'échec.
   */
  get selectedModelMissing(): boolean {
    const chosen = this.activeConnection?.selectedModelId;
    if (!chosen || this.models.length === 0) return false;
    return !this.models.some((m) => m.id === chosen);
  }

  /** Fixe le modèle de la connexion active ; null = automatique. */
  async selectModel(modelId: string | null): Promise<void> {
    const connection = this.activeConnection;
    if (!connection) return;
    await this.updateConnection({
      ...connection,
      selectedModelId: modelId?.trim() || null,
    });
    this.lastPromptTokens = null;
    this.lastPromptContextTokens = null;
    this.lastReplyTokenBudget = null;
  }

  // -------------------------------------------------------------------------
  // Connexions
  // -------------------------------------------------------------------------

  /**
   * Change de serveur. Chaque connexion garde son modèle et sa clé : la liste
   * des modèles et l'état de connexion, eux, appartenaient au précédent et
   * sont donc repris de zéro.
   */
  async useConnection(id: string): Promise<void> {
    if (!this.connections.some((c) => c.id === id)) return;
    if (this.settings.activeConnectionId === id) return;
    this.settings.activeConnectionId = id;
    await this.saveSettings();
    this.models = [];
    this.connected = null;
    this.errorBanner = null;
    this.lastPromptTokens = null;
    this.lastPromptContextTokens = null;
    this.lastReplyTokenBudget = null;
    await this.refreshConnection();
  }

  async addConnection(input: ConnectionInput, activate = true): Promise<Connection> {
    const created = await connectionRepo.create(input);
    this.connections = [...this.connections, created];
    if (activate) {
      this.settings.activeConnectionId = created.id;
      await this.saveSettings();
      this.models = [];
      this.connected = null;
      await this.refreshConnection();
    }
    return created;
  }

  async updateConnection(connection: Connection): Promise<void> {
    const saved = await connectionRepo.update(connection);
    this.connections = this.connections.map((c) =>
      c.id === saved.id ? saved : c,
    );
  }

  /** Copie d'une connexion : même serveur, autre clé ou autre modèle. */
  async duplicateConnection(id: string): Promise<void> {
    const source = this.connections.find((c) => c.id === id);
    if (!source) return;
    await this.addConnection({
      name: `${source.name} (copie)`,
      baseUrl: source.baseUrl,
      allowRemoteHosts: source.allowRemoteHosts,
      timeoutMs: source.timeoutMs,
      selectedModelId: source.selectedModelId,
    });
  }

  /**
   * Supprime une connexion et la clé qui l'accompagne. La dernière ne peut pas
   * partir : l'application n'aurait plus aucun serveur où s'adresser.
   */
  async removeConnection(id: string): Promise<void> {
    if (this.connections.length <= 1) return;
    const wasActive = this.activeConnection?.id === id;
    await connectionRepo.remove(id);
    await forgetApiKey(id);
    this.connections = this.connections.filter((c) => c.id !== id);
    if (wasActive) {
      this.settings.activeConnectionId = this.connections[0]?.id ?? null;
      await this.saveSettings();
      this.models = [];
      this.connected = null;
      await this.refreshConnection();
    }
  }

  /** État émotionnel de la persona principale (en-tête, avatar par défaut). */
  get emotionalState(): EmotionalState | null {
    const persona = this.activePersona;
    if (!persona || !this.settings.emotionEnabled) return null;
    return this.emotionalStates[persona.id] ?? null;
  }

  stateFor(personaId: string | null | undefined): EmotionalState | null {
    if (!personaId || !this.settings.emotionEnabled) return null;
    return this.emotionalStates[personaId] ?? null;
  }

  reactionFor(personaId: string | null | undefined): EmotionalReaction | null {
    if (!personaId || !this.settings.emotionEnabled) return null;
    return this.emotionalReactions[personaId] ?? null;
  }

  variantsFor(personaId: string | null | undefined): AvatarVariant[] {
    if (!personaId) return [];
    return this.avatarVariantsByPersona[personaId] ?? [];
  }

  /** Nom sous lequel les personnages désignent l'utilisateur. */
  get userName(): string {
    return this.settings.userName.trim() || this.pack.scene.userLabel;
  }

  /** Roster de la scène, tel que le directeur l'attend. */
  get roster(): Participant[] {
    return this.participants.map((p) => ({ id: p.id, name: p.name }));
  }

  /**
   * Toute la distribution de la soirée : les présents, puis ceux qui ont parlé
   * avant de sortir. C'est elle qui concourt aux Molières.
   */
  get sceneCast(): Participant[] {
    const cast = [...this.roster];
    for (const m of this.messages) {
      if (m.kind !== "speech" || m.role !== "assistant" || !m.personaId) continue;
      if (cast.some((p) => p.id === m.personaId)) continue;
      cast.push({ id: m.personaId, name: this.labelFor(m) });
    }
    return cast;
  }

  /** Nom affiché du locuteur d'un message, même si la persona a disparu. */
  labelFor = (message: Message): string => {
    if (message.kind === "narration") return t().app.narrationSpeaker;
    if (message.role === "user") return this.userName;
    const persona = this.personaById(message.personaId);
    return persona?.name ?? message.personaName ?? this.pack.scene.unknownSpeakerLabel;
  };

  /**
   * À qui une réplique s'adressait, vu par `readerId`. « toi » quand c'est
   * lui — sans quoi le tutoiement d'une réplique transmise reste ambigu.
   */
  addresseeLabelFor(readerId: string) {
    return (message: Message): string | null => {
      const target = message.addressee;
      if (!target || target === message.personaId) return null;
      if (target === readerId) return "toi";
      if (target === USER_ADDRESSEE) return this.userName;
      return this.personaById(target)?.name ?? null;
    };
  }

  personaNamesOf(conversationId: string): string[] {
    const ids = this.participantsByConversation[conversationId] ?? [];
    return ids
      .map((id) => this.personaById(id)?.name)
      .filter((n): n is string => Boolean(n));
  }

  /**
   * Nombre de répliques enchaînées depuis le dernier message de l'utilisateur.
   * Sert à borner les échanges entre personnages.
   */
  get consecutiveAiTurns(): number {
    let count = 0;
    for (let i = this.messages.length - 1; i >= 0; i--) {
      // Une didascalie relance la scène : elle remet le compteur à zéro.
      if (this.messages[i].role === "user") break;
      count += 1;
    }
    return count;
  }

  /**
   * Vrai quand la scène attend réellement l'utilisateur. C'est la seule
   * condition qui doit gouverner la zone de saisie : `turnInProgress` seul
   * laissait passer la régénération, dont l'envoi retombait ensuite dans le
   * vide sans que rien ne l'explique.
   */
  get userHasFloor(): boolean {
    return (
      !this.streaming &&
      !this.turnInProgress &&
      !this.directing &&
      !this.summarizing
    );
  }

  /** Ce qui occupe la scène en ce moment, du plus visible au plus discret. */
  get turnPhase(): TurnPhase {
    if (this.streaming) return "speaking";
    if (this.directing) return "directing";
    if (this.summarizing) return "compressing";
    if (this.turnInProgress) return "wrapping";
    return "idle";
  }

  get canContinueScene(): boolean {
    return (
      !this.streaming &&
      this.participants.length > 1 &&
      (this.userSilent ||
        (this.messages.length > 0 &&
          this.consecutiveAiTurns <
            this.participants.length * MAX_CONSECUTIVE_AI_TURNS))
    );
  }

  // -------------------------------------------------------------------------
  // Chargement initial
  // -------------------------------------------------------------------------

  async init(): Promise<void> {
    this.settings = await settingsRepo.load();
    setUiLocale(this.settings.uiLocale);
    // Reprend au besoin l'ancienne configuration unique : au premier
    // démarrage après mise à jour, elle devient la première connexion.
    this.connections = await connectionRepo.listOrSeed();
    if (
      !this.settings.activeConnectionId ||
      !this.connections.some((c) => c.id === this.settings.activeConnectionId)
    ) {
      this.settings.activeConnectionId = this.connections[0]?.id ?? null;
      await this.saveSettings();
    }
    this.personas = await personaRepo.list();
    await this.reloadAvatarVariants();
    this.conversations = await conversationRepo.list();
    await this.reloadParticipantIndex();
    // Aucun salon n'est ouvert d'office : on entre dans une salle vide, et
    // c'est l'utilisateur qui lève le rideau.
    await this.refreshEmotionalState();
    this.loaded = true;
    void this.refreshConnection();
    setInterval(() => void this.refreshConnection(), 30_000);
  }

  private async reloadParticipantIndex(): Promise<void> {
    const rows = await participantRepo.listAll();
    const index: Record<string, string[]> = {};
    for (const row of rows) {
      (index[row.conversationId] ??= []).push(row.personaId);
    }
    this.participantsByConversation = index;
  }

  async refreshConnection(): Promise<void> {
    const target = this.target;
    if (!target) {
      this.connected = false;
      return;
    }
    try {
      await testConnection(target);
      this.connected = true;
      if (this.models.length === 0) await this.refreshModels();
    } catch {
      this.connected = false;
    }
  }

  async refreshModels(): Promise<void> {
    const target = this.target;
    if (!target) {
      this.models = [];
      return;
    }
    try {
      this.models = await listModels(target);
    } catch {
      this.models = [];
    }
  }

  /**
   * Capacité retenue pour un modèle. La liste des modèles est rafraîchie à
   * chaque connexion : la valeur annoncée par le serveur y est donc à jour, y
   * compris après un rechargement du modèle avec une autre capacité.
   */
  contextBudgetFor(modelId: string, manual?: number): ContextBudget {
    return resolveContextBudget({
      manual,
      detected: this.models.find((m) => m.id === modelId)?.contextLength,
      fallback: this.settings.logicalContextTokens,
    });
  }

  async saveSettings(): Promise<void> {
    // L'interface se retraduit immédiatement : attendre l'écriture disque
    // ferait clignoter le réglage qu'on vient de changer.
    setUiLocale(this.settings.uiLocale);
    await settingsRepo.save(this.settings);
  }

  /**
   * Pack de prompts de la langue de jeu. Distinct de la langue de l'interface :
   * c'est lui qui décide dans quelle langue les personnages répondent.
   */
  get pack() {
    return promptPack(this.settings.conversationLanguage);
  }

  // -------------------------------------------------------------------------
  // Conversations et composition de la scène
  // -------------------------------------------------------------------------

  async openConversation(id: string): Promise<void> {
    if (this.userSilent) this.reclaimFloor();
    this.turnAborted = true;
    this.cancelIdleChatter();
    // Un message en attente appartient à la scène où il a été écrit ; il ne
    // doit pas suivre l'utilisateur dans une autre conversation.
    this.queuedMessage = null;
    this.pendingSceneActions = [];
    this.curtainCallOpen = false;
    this.curtainPausedScene = false;
    if (this.streaming) await this.cancelGeneration();
    this.currentConversationId = id;
    this.interactionAttempts.clear();
    this.messages = await messageRepo.list(id);
    this.lastPromptTokens = null;
    this.lastPromptContextTokens = null;
    this.lastReplyTokenBudget = null;
    this.view = "chat";
    const participants = await participantRepo.list(id);
    this.participantIds = participants.filter((p) => p.active).map((p) => p.personaId);
    this.participantsByConversation = {
      ...this.participantsByConversation,
      [id]: participants.map((p) => p.personaId),
    };
    this.presenceSpans = await presenceRepo.list(id);
    this.composerTargetId = null;
    await this.refreshEmotionalState();
  }

  /** Rebaisse le rideau : plus aucun salon à l'écran. */
  closeConversation(): void {
    if (this.userSilent) this.reclaimFloor();
    this.turnAborted = true;
    this.skipReveal();
    this.cancelIdleChatter();
    this.queuedMessage = null;
    this.pendingSceneActions = [];
    this.curtainCallOpen = false;
    this.curtainPausedScene = false;
    this.currentConversationId = null;
    this.interactionAttempts.clear();
    // Rouvrir la scène redonne une chance à l'auteur.
    this.objectiveAttempts.clear();
    this.messages = [];
    this.participantIds = [];
    this.presenceSpans = [];
    this.composerTargetId = null;
    this.lastPromptTokens = null;
    this.lastPromptContextTokens = null;
    this.lastReplyTokenBudget = null;
  }

  /** Nouvelle conversation ; `personaIds` définit la scène, le premier est principal. */
  async newConversation(
    personaIds: string[],
    options: { title?: string; sceneDescription?: string | null } = {},
  ): Promise<void> {
    const ids = personaIds.filter(Boolean);
    if (ids.length === 0) {
      this.view = "personas";
      return;
    }
    const conv = await conversationRepo.create(
      ids[0],
      options.title?.trim() || "Nouvelle conversation",
      ids,
      options.sceneDescription?.trim() || null,
    );
    this.conversations = [conv, ...this.conversations];
    this.participantsByConversation = {
      ...this.participantsByConversation,
      [conv.id]: ids,
    };
    await this.openConversation(conv.id);
  }

  async deleteConversation(id: string): Promise<void> {
    await conversationRepo.remove(id);
    this.conversations = this.conversations.filter((c) => c.id !== id);
    const index = { ...this.participantsByConversation };
    delete index[id];
    this.participantsByConversation = index;
    if (this.currentConversationId === id) {
      this.closeConversation();
    }
  }

  /**
   * Redéfinit la scène d'une conversation. Un personnage qui rejoint une
   * scène déjà commencée ne connaît que ce qui se dit à partir de son
   * arrivée ; un personnage qui part laisse ses répliques dans l'historique.
   */
  async setParticipants(personaIds: string[]): Promise<void> {
    const conv = this.currentConversation;
    if (!conv || personaIds.length === 0) return;
    const enteredAt = this.messages.length > 0 ? new Date().toISOString() : null;
    await participantRepo.replace(conv.id, personaIds, enteredAt);
    this.presenceSpans = await presenceRepo.list(conv.id);
    this.participantIds = personaIds;
    if (this.userSilent && !this.isGroupConversation) this.reclaimFloor();
    this.participantsByConversation = {
      ...this.participantsByConversation,
      [conv.id]: personaIds,
    };
    if (!personaIds.includes(conv.personaId)) {
      const updated = { ...conv, personaId: personaIds[0] };
      await conversationRepo.update(updated);
      this.conversations = this.conversations.map((c) =>
        c.id === conv.id ? updated : c,
      );
    }
    if (this.composerTargetId && !personaIds.includes(this.composerTargetId)) {
      this.composerTargetId = null;
    }
    await this.refreshEmotionalState();
  }

  async addParticipant(personaId: string): Promise<void> {
    if (this.participantIds.includes(personaId)) return;
    await this.setParticipants([...this.participantIds, personaId]);
  }

  async removeParticipant(personaId: string): Promise<void> {
    const remaining = this.participantIds.filter((id) => id !== personaId);
    if (remaining.length === 0) return;
    await this.setParticipants(remaining);
  }

  /** Modifie la situation de départ de la conversation courante. */
  async setSceneDescription(text: string): Promise<void> {
    const conv = this.currentConversation;
    if (!conv) return;
    const updated = { ...conv, sceneDescription: text.trim() || null };
    await conversationRepo.update(updated);
    this.conversations = this.conversations.map((c) =>
      c.id === conv.id ? updated : c,
    );
  }

  /** Réordonne la parole d'un participant d'un cran. */
  async moveParticipant(personaId: string, delta: -1 | 1): Promise<void> {
    const ids = [...this.participantIds];
    const from = ids.indexOf(personaId);
    const to = from + delta;
    if (from === -1 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    await this.setParticipants(ids);
  }

  /**
   * Insère une didascalie : elle n'appartient à aucun locuteur. Le rôle dit
   * qui l'a écrite — l'utilisateur, ou le modèle pour un imprévu. Ce dernier
   * ne remet donc pas à zéro le compteur de répliques autonomes : une scène
   * laissée seule ne peut pas se relancer indéfiniment.
   */
  private async addNarration(
    conversationId: string,
    text: string,
    author: Message["role"] = "user",
  ): Promise<Message | null> {
    const content = text.trim();
    if (!content) return null;
    const message = await messageRepo.create(
      conversationId,
      author,
      content,
      "complete",
      null,
      "narration",
    );
    if (this.currentConversationId === conversationId) {
      this.messages = [...this.messages, message];
    }
    return message;
  }

  /**
   * Fait entrer un personnage en cours de conversation. La didascalie est
   * rédigée par l'utilisateur : c'est elle qui informe les autres personnages
   * de l'arrivée. L'entrant ne sait rien de ce qui s'est dit avant : il ne
   * voit l'historique qu'à partir de cette didascalie.
   */
  async enterScene(
    personaId: string,
    description: string,
    react = true,
  ): Promise<void> {
    const conv = this.currentConversation;
    const persona = this.personaById(personaId);
    if (!conv || !persona) return;
    if (this.streaming || this.turnInProgress) {
      this.pendingSceneActions = [
        ...this.pendingSceneActions,
        { kind: "enter", personaId, description, react },
      ];
      this.interruptScene();
      this.notice = t().app.personaWillEnter(persona.name);
      return;
    }
    if (this.participantIds.includes(personaId)) return;

    await participantRepo.join(conv.id, personaId);
    this.presenceSpans = await presenceRepo.list(conv.id);
    const participants = await participantRepo.list(conv.id);
    this.participantIds = participants.filter((p) => p.active).map((p) => p.personaId);
    this.participantsByConversation = {
      ...this.participantsByConversation,
      [conv.id]: this.participantIds,
    };
    await this.refreshEmotionalState();
    await this.addNarration(conv.id, description);
    if (react) await this.reactToScene(conv.id, personaId);
  }

  /** Fait sortir un personnage ; ses répliques restent dans l'historique. */
  async leaveScene(
    personaId: string,
    description: string,
    react = true,
  ): Promise<void> {
    const conv = this.currentConversation;
    const persona = this.personaById(personaId);
    if (!conv || !persona) return;
    if (this.streaming || this.turnInProgress) {
      this.pendingSceneActions = [
        ...this.pendingSceneActions,
        { kind: "leave", personaId, description, react },
      ];
      this.interruptScene();
      this.notice = t().app.personaWillLeave(persona.name);
      return;
    }
    if (this.participantIds.length <= 1) return;
    if (!this.participantIds.includes(personaId)) return;

    await participantRepo.leave(conv.id, personaId);
    this.presenceSpans = await presenceRepo.list(conv.id);
    this.participantIds = this.participantIds.filter((id) => id !== personaId);
    if (this.userSilent && !this.isGroupConversation) this.reclaimFloor();
    this.participantsByConversation = {
      ...this.participantsByConversation,
      [conv.id]: this.participantIds,
    };
    if (this.composerTargetId === personaId) this.composerTargetId = null;
    if (!this.participantIds.includes(conv.personaId)) {
      const updated = { ...conv, personaId: this.participantIds[0] };
      await conversationRepo.update(updated);
      this.conversations = this.conversations.map((c) =>
        c.id === conv.id ? updated : c,
      );
    }
    await this.addNarration(conv.id, description);
    if (react) await this.reactToScene(conv.id);
  }

  /**
   * Un tour de réaction à une didascalie, sans message de l'utilisateur.
   * Celui qui entre parle d'abord, seul à recevoir la consigne qui lui dit que
   * l'arrivée est la sienne : les autres réagissent ensuite à ce qu'il a fait.
   */
  private async reactToScene(
    conversationId: string,
    entrantId: string | null = null,
  ): Promise<void> {
    if (this.participantIds.length === 0) return;
    await this.withTurn(async () => {
      const entrant = this.personaById(entrantId);
      const completed =
        !entrant ||
        (await this.playRound(
          conversationId,
          [entrant.id],
          () => describeOwnEntrance(entrant.name, this.pack),
          true,
        ));
      if (completed) {
        await this.playRound(
          conversationId,
          this.participantIds.filter((id) => id !== entrantId),
          () => describeSceneEvent(this.userName, this.pack),
        );
      }
      this.pendingSpeakerIds = [];
      await this.runPostTurnTasks(conversationId);
    });
  }

  /** Remplace la scène par une seule persona (ancien « changer de persona »). */
  async changeConversationPersona(personaId: string): Promise<void> {
    const conv = this.currentConversation;
    if (!conv) return;
    const updated = { ...conv, personaId };
    await conversationRepo.update(updated);
    this.conversations = this.conversations.map((c) =>
      c.id === conv.id ? updated : c,
    );
    await this.setParticipants([personaId]);
  }

  // -------------------------------------------------------------------------
  // État émotionnel et avatars
  // -------------------------------------------------------------------------

  async refreshEmotionalState(): Promise<void> {
    const targets = new Set<string>();
    for (const persona of this.participants) targets.add(persona.id);
    const active = this.activePersona;
    if (active) targets.add(active.id);
    // Les images importées ne dépendent pas des émotions : un portrait de
    // carte s'affiche aussi quand elles sont désactivées.
    await this.reloadAvatarVariants();
    if (!this.settings.emotionEnabled) {
      this.emotionalStates = {};
      this.emotionalReactions = {};
      return;
    }
    const now = new Date();
    const states: Record<string, EmotionalState> = {};
    for (const personaId of targets) {
      if (!this.personaById(personaId)) continue;
      const stored = (await emotionRepo.get(personaId)) ?? neutralState(personaId, now);
      const temporal = buildTemporalContext(now, stored.updatedAt, this.pack);
      states[personaId] = applyDecay(stored, now, temporal.dayPeriod);
    }
    this.emotionalStates = states;
  }

  /**
   * Images importées de tous les personnages, pas seulement ceux de la scène :
   * la liste des conversations, la distribution et le nouveau salon les
   * montrent aussi.
   */
  async reloadAvatarVariants(): Promise<void> {
    const variants: Record<string, AvatarVariant[]> = {};
    for (const persona of this.personas) {
      if (persona.avatarSetId) variants[persona.id] = await avatarRepo.variants(persona.avatarSetId);
    }
    this.avatarVariantsByPersona = variants;
  }

  async resetEmotionalState(personaId: string): Promise<void> {
    const state = neutralState(personaId, new Date());
    await emotionRepo.save(state);
    this.emotionalStates = { ...this.emotionalStates, [personaId]: state };
    this.emotionalReactions = { ...this.emotionalReactions, [personaId]: null };
  }

  // -------------------------------------------------------------------------
  // Envoi de message et tours de parole
  // -------------------------------------------------------------------------

  /**
   * Écrire quand la parole n'est pas encore revenue n'est pas une erreur :
   * le message est mis de côté et part de lui-même à la fin du tour.
   */
  queueMessage(text: string, mode: "speech" | "scene"): void {
    const content = text.trim();
    if (!content) return;
    if (this.userSilent) this.reclaimFloor();
    this.queuedMessage = { text: content, mode };
    this.cancelIdleChatter();
  }

  /**
   * L'utilisateur reprend la parole pendant que les personnages échangent
   * entre eux. On ne coupe pas celui qui est en train de parler — sa réplique
   * va à son terme — mais les tours prévus derrière lui tombent.
   */
  interruptScene(): void {
    if (!this.autonomousTurn) return;
    this.turnAborted = true;
    this.pendingSpeakerIds = [];
  }

  /** Reprend le message en attente pour le remettre dans la zone de saisie. */
  unqueueMessage(): string {
    const pending = this.queuedMessage;
    this.queuedMessage = null;
    return pending?.text ?? "";
  }

  /** Envoie le message mis en attente, une fois la parole revenue. */
  private async flushQueuedMessage(): Promise<void> {
    const pending = this.queuedMessage;
    if (!pending) return;
    if (!this.userHasFloor) {
      // La scène a repris la parole entre-temps. On retente : un message mis
      // en file doit finir par partir, jamais rester coincé.
      setTimeout(() => void this.flushQueuedMessage(), 150);
      return;
    }
    this.queuedMessage = null;
    if (pending.mode === "scene") await this.sendSceneEvent(pending.text);
    else await this.sendMessage(pending.text);
  }

  /** Joue la prochaine entrée/sortie mise en attente. */
  private async flushPendingSceneAction(): Promise<void> {
    if (this.flushingSceneAction) return;
    const pending = this.pendingSceneActions[0];
    if (!pending) return;
    if (!this.userHasFloor) {
      setTimeout(() => void this.flushPendingSceneAction(), 150);
      return;
    }
    this.flushingSceneAction = true;
    this.pendingSceneActions = this.pendingSceneActions.slice(1);
    try {
      if (pending.kind === "twist") {
        await this.triggerTwist(pending.theme);
      } else if (pending.kind === "enter") {
        await this.enterScene(
          pending.personaId,
          pending.description,
          pending.react,
        );
      } else {
        await this.leaveScene(
          pending.personaId,
          pending.description,
          pending.react,
        );
      }
    } finally {
      this.flushingSceneAction = false;
      // Un tour de réaction appelle aussi `releaseFloor`, mais pendant que ce
      // vidage est verrouillé. On relance donc la file une fois l'action finie.
      if (this.userHasFloor) this.releaseFloor();
    }
  }

  /**
   * Fin de tour : soit un message attendait son moment, soit le silence de
   * l'utilisateur recommence à compter.
   */
  private releaseFloor(): void {
    if (this.turnAborted || this.errorBanner || !this.isGroupConversation) {
      this.userSilent = false;
    }
    if (this.pendingSceneActions.length > 0) {
      setTimeout(() => void this.flushPendingSceneAction(), 0);
      return;
    }
    if (this.queuedMessage) {
      // Le tour courant n'a pas fini de se dérouler ; on laisse la pile se
      // vider avant de relancer, sinon les garde-fous d'envoi refusent.
      setTimeout(() => void this.flushQueuedMessage(), 0);
      return;
    }
    if (!this.turnAborted && !this.errorBanner) this.scheduleIdleChatter();
  }

  async sendMessage(text: string): Promise<void> {
    const content = text.trim();
    if (!content) return;
    if (this.userSilent) this.reclaimFloor();
    // La parole n'était pas revenue — la scène a repris juste avant l'envoi.
    // Mettre de côté plutôt que jeter : sans cela le message apparaissait à
    // l'écran sans que personne n'y réponde jamais.
    if (this.streaming || this.turnInProgress) {
      this.queueMessage(content, "speech");
      return;
    }
    this.cancelIdleChatter();
    this.errorBanner = null;

    let conv = this.requireConversation();
    if (!conv) return;

    // Le destinataire est résolu ici, avec le plan du directeur : le déduire
    // du texte à l'affichage raterait le choix fait dans « Répondre : ».
    const plan = planSpeakers(
      content,
      this.roster,
      this.composerTargetId,
      this.pack,
    );
    const userMessage = await messageRepo.create(
      conv.id,
      "user",
      content,
      "complete",
      null,
      "speech",
      plan.reason !== "all" && plan.personaIds.length === 1
        ? plan.personaIds[0]
        : null,
    );
    this.messages = [...this.messages, userMessage];

    conv = await this.titleFromFirstMessage(conv, content);

    await this.runTurns(conv.id, plan.personaIds, this.addressingFor(plan), false, plan.reason !== "all");
  }

  /**
   * Un salon ne naît jamais par accident : il se crée depuis le lever de
   * rideau, avec sa distribution et sa situation de départ. Écrire dans le
   * vide renvoie donc à cet écran plutôt que d'improviser une scène sans décor.
   */
  private requireConversation(): Conversation | null {
    const current = this.currentConversation;
    if (current) return current;
    this.view = "new-chat";
    return null;
  }

  private async titleFromFirstMessage(
    conv: Conversation,
    content: string,
  ): Promise<Conversation> {
    if (conv.title !== "Nouvelle conversation") return conv;
    const title = content.length > 48 ? `${content.slice(0, 48)}…` : content;
    const updated = { ...conv, title };
    await conversationRepo.update(updated);
    this.conversations = this.conversations.map((c) =>
      c.id === updated.id ? updated : c,
    );
    return updated;
  }

  /**
   * Événement de scène décrit par l'utilisateur : un bruit, une sonnette, une
   * lumière qui s'éteint. Ce n'est la parole de personne — c'est une
   * didascalie, transmise sans locuteur, à laquelle les personnages réagissent.
   */
  async sendSceneEvent(text: string): Promise<void> {
    const content = text.trim();
    if (!content) return;
    if (this.userSilent) this.reclaimFloor();
    if (this.streaming || this.turnInProgress) {
      this.queueMessage(content, "scene");
      return;
    }
    this.cancelIdleChatter();
    this.errorBanner = null;

    let conv = this.requireConversation();
    if (!conv) return;
    await this.addNarration(conv.id, content);
    conv = await this.titleFromFirstMessage(conv, content);
    await this.runTurns(conv.id, [...this.participantIds], () =>
      describeSceneEvent(this.userName, this.pack),
    );
  }

  /**
   * Laisse le personnage suivant réagir sans nouveau message de l'utilisateur.
   * C'est aussi ce que déclenche la minuterie de silence.
   */
  async continueScene(silent = false): Promise<void> {
    const conv = this.currentConversation;
    if (!conv || !this.userHasFloor) return;
    if (!this.canContinueScene) {
      if (!silent) {
        this.notice = t().app.autoTurnsExhausted;
      }
      return;
    }
    const order = planContinuation(this.roster, this.lastSpeakerId());
    if (order.length === 0) return;
    this.cancelIdleChatter();
    this.errorBanner = null;
    // La consultation du metteur en scène fait déjà partie du tour autonome :
    // l'utilisateur doit pouvoir la couper comme le reste, et elle doit se
    // dérouler *sous* le verrou — sinon un message envoyé pendant qu'on décide
    // trouvait la scène libre puis se faisait refuser le tour qui suit.
    await this.withTurn(async () => {
      this.autonomousTurn = true;
      await this.playTurn(conv.id, order.slice(0, 1), () =>
        this.userSilent
          ? this.pack.scene.userSilentTurn(this.userName)
          : describeAutonomousTurn(this.userName, this.pack),
      );
    });
  }

  /** Cède la parole jusqu'à une intervention explicite, sans écrire de faux message. */
  async staySilent(): Promise<void> {
    if (!this.isGroupConversation || this.queuedMessage || this.pendingSceneActions.length) return;
    this.userSilent = true;
    this.idlePaused = false;
    this.errorBanner = null;
    this.notice = null;
    this.cancelIdleChatter();
    if (this.userHasFloor) await this.continueScene();
  }

  /** Laisse finir la réplique en cours, puis attend l'utilisateur. */
  reclaimFloor(): void {
    this.userSilent = false;
    this.idlePaused = true;
    this.cancelIdleChatter();
    this.interruptScene();
  }

  // -------------------------------------------------------------------------
  // Baisser le rideau : critique et Molières
  // -------------------------------------------------------------------------

  /**
   * Fige la scène le temps de lire la presse, et commande une critique si la
   * pièce a avancé depuis la dernière.
   */
  lowerCurtain(): void {
    const conv = this.currentConversation;
    if (!conv) return;
    this.curtainPausedScene = false;
    this.curtainHeldIdleTimer = false;
    if (this.userSilent) {
      this.reclaimFloor();
    } else if (!this.idlePaused) {
      this.idlePaused = true;
      this.curtainPausedScene = true;
      this.curtainHeldIdleTimer = this.idleTimer !== null;
      this.cancelIdleChatter();
    }
    this.curtainCallOpen = true;
    const existing = this.reviews[conv.id];
    const lines = sceneStats(this.messages).lines;
    // L'arbitre d'abord : la critique, commandée juste après, attend son verdict.
    if (!this.verdictsSettled(conv)) void this.requestVerdicts();
    if (!existing || (existing.status !== "loading" && existing.lineCount !== lines)) {
      void this.requestReview();
    }
  }

  /**
   * Relève le rideau et rend la scène dans l'état où il l'avait trouvée : la
   * pause qu'il a posée est levée, et le compte à rebours ne reprend que s'il
   * courait déjà — rouvrir une scène pour lire la presse ne doit pas la relancer.
   */
  raiseCurtain(): void {
    this.curtainCallOpen = false;
    if (this.curtainPausedScene && this.idlePaused) {
      this.idlePaused = false;
      if (this.curtainHeldIdleTimer) this.scheduleIdleChatter();
    }
    this.curtainPausedScene = false;
    this.curtainHeldIdleTimer = false;
  }

  async requestReview(): Promise<void> {
    const conv = this.currentConversation;
    if (!conv) return;
    // La scène telle qu'au baisser du rideau : on peut changer de conversation
    // pendant que l'arbitre délibère.
    const messages = this.messages;
    const sceneCast = this.sceneCast;
    const lineCount = sceneStats(messages).lines;
    if (lineCount < MIN_LINES_FOR_REVIEW) return;
    const previous = this.reviews[conv.id]?.review ?? null;
    const settle = (status: "ready" | "failed", review: SceneReview | null) => {
      this.reviews = { ...this.reviews, [conv.id]: { status, review, lineCount } };
    };
    const target = this.target;
    const modelId = this.activeModelId;
    if (!target || !modelId) {
      settle("failed", previous);
      return;
    }
    this.reviews = {
      ...this.reviews,
      [conv.id]: { status: "loading", review: previous, lineCount },
    };
    const castIds = sceneCast.map((p) => p.id);
    const summary = this.memoryDigestFor(conv);
    const label = this.labelFor;
    const userName = this.userName;
    const pack = this.pack;
    await this.verdictJobs.get(conv.id);
    const profile = await profileRepo.get(modelId);
    const review = await writeReview({
      connection: target,
      modelId,
      cast: castIds.map((id) => {
        const persona = this.personaById(id);
        return {
          name: persona?.name ?? sceneCast.find((p) => p.id === id)?.name ?? "?",
          description: persona?.description ?? null,
        };
      }),
      sceneDescription: conv.sceneDescription,
      summary,
      messages,
      label,
      userName,
      extraParameters: profile.customParameters,
      pack,
      objectives: this.objectivesDigest(conv, castIds, this.settledVerdicts(conv, castIds)),
    });
    settle(review ? "ready" : "failed", review ?? previous);
  }

  /** Les objectifs que le rideau dévoile : ceux de toute la distribution, sortis compris. */
  get curtainGoals(): JudgedGoal[] {
    const conv = this.currentConversation;
    return conv ? this.judgedGoals(conv, this.sceneCast.map((p) => p.id)) : [];
  }

  private judgedGoals(conv: Conversation, personaIds: string[]): JudgedGoal[] {
    if (!this.settings.sceneObjectives) return [];
    return personaIds.flatMap((id) => {
      const objective = activeObjective(conv.objectives, id);
      const name = this.personaById(id)?.name;
      return objective && name
        ? [{ personaId: id, name, goal: objective.goal, secret: objective.secret }]
        : [];
    });
  }

  /** Les verdicts rendus sur ces objectifs-là, ou null s'ils ont changé depuis. */
  private settledVerdicts(conv: Conversation, personaIds: string[]): GoalVerdict[] | null {
    const entry = this.verdicts[conv.id];
    const goals = this.judgedGoals(conv, personaIds);
    if (!entry || entry.goalsKey !== goalsKey(goals)) return null;
    return entry.verdicts.length ? entry.verdicts : null;
  }

  /** Rien à juger, un jugement en cours, ou un verdict rendu sur la scène telle qu'elle est. */
  private verdictsSettled(conv: Conversation): boolean {
    const goals = this.judgedGoals(conv, this.sceneCast.map((p) => p.id));
    if (goals.length === 0) return true;
    const entry = this.verdicts[conv.id];
    if (!entry) return false;
    if (entry.status === "loading") return true;
    return entry.lineCount === sceneStats(this.messages).lines && entry.goalsKey === goalsKey(goals);
  }

  /**
   * Fait juger les objectifs secrets. Un jugement déjà en cours pour cette
   * conversation est rendu tel quel plutôt que relancé.
   */
  requestVerdicts(): Promise<void> {
    const conv = this.currentConversation;
    if (!conv) return Promise.resolve();
    const running = this.verdictJobs.get(conv.id);
    if (running) return running;
    const job = this.judgeScene(conv).finally(() => this.verdictJobs.delete(conv.id));
    this.verdictJobs.set(conv.id, job);
    return job;
  }

  private async judgeScene(conv: Conversation): Promise<void> {
    const messages = this.messages;
    const lineCount = sceneStats(messages).lines;
    const goals = this.judgedGoals(conv, this.sceneCast.map((p) => p.id));
    if (lineCount < MIN_LINES_FOR_REVIEW || goals.length === 0) return;
    const key = goalsKey(goals);
    const previous = this.verdicts[conv.id];
    // Un ancien verdict reste affiché pendant qu'on rejuge, s'il porte sur les mêmes objectifs.
    const kept = previous?.goalsKey === key ? previous.verdicts : [];
    const settle = (status: "loading" | "ready" | "failed", verdicts: GoalVerdict[]) => {
      this.verdicts = { ...this.verdicts, [conv.id]: { status, verdicts, lineCount, goalsKey: key } };
    };
    const target = this.target;
    const modelId = this.activeModelId;
    if (!target || !modelId) {
      settle("failed", kept);
      return;
    }
    settle("loading", kept);
    const summary = this.memoryDigestFor(conv);
    const profile = await profileRepo.get(modelId);
    const verdicts = await judgeObjectives({
      connection: target,
      modelId,
      goals,
      sceneDescription: conv.sceneDescription,
      summary,
      messages,
      label: this.labelFor,
      userName: this.userName,
      extraParameters: profile.customParameters,
      pack: this.pack,
    });
    settle(verdicts ? "ready" : "failed", verdicts ?? kept);
  }

  // -------------------------------------------------------------------------
  // Reprise automatique après un silence
  // -------------------------------------------------------------------------

  /**
   * Programme la reprise de la scène si l'utilisateur reste silencieux.
   * Le mode « Se taire » enchaîne sans le délai ni le plafond habituels.
   */
  private scheduleIdleChatter(): void {
    this.cancelIdleChatter();
    const seconds = this.settings.idleChatterSeconds;
    // Le silence de l'utilisateur ne compte pas quand il a justement écrit :
    // aucune reprise autonome tant que son message n'est pas parti.
    if (this.queuedMessage || this.pendingSceneActions.length || !this.userHasFloor) return;
    if (this.errorBanner || this.idlePaused || (!this.userSilent && seconds <= 0)) return;
    if (this.participants.length < 2 || !this.canContinueScene) return;
    const delay = this.userSilent ? 750 : seconds * 1000;
    this.idleResumeAt = this.userSilent ? null : Date.now() + delay;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      this.idleResumeAt = null;
      void this.continueScene(true);
    }, delay);
  }

  /** Annule la reprise programmée : l'utilisateur s'est manifesté. */
  cancelIdleChatter(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.idleResumeAt = null;
  }

  /** Suspend ou relance la vie autonome de la scène. */
  toggleIdlePause(): void {
    if (this.userSilent) {
      this.reclaimFloor();
      return;
    }
    this.idlePaused = !this.idlePaused;
    if (this.idlePaused) {
      this.cancelIdleChatter();
    } else {
      this.scheduleIdleChatter();
    }
  }

  /**
   * Frappe au clavier, ouverture d'un panneau : l'utilisateur est là, on
   * repousse la reprise plutôt que de lui couper la parole.
   */
  noteUserActivity(): void {
    if (this.userSilent) return;
    if (this.idleTimer !== null) this.scheduleIdleChatter();
  }

  /**
   * Ordre de parole du tour. Le choix explicite de l'utilisateur — mention,
   * apostrophe, sélecteur — n'est jamais soumis au modèle : c'est une
   * instruction, pas une suggestion. Le directeur n'intervient que lorsque le
   * message s'adresse à la cantonade, et son échec retombe sur `fallback`.
   */
  private async decideSpeakers(
    fallback: string[],
    options: { afterUserMessage: boolean; consultModel: boolean },
  ): Promise<string[]> {
    const last = this.messages[this.messages.length - 1];
    const recipient = last?.interaction?.addresseeId ?? last?.addressee;
    const directed = last?.kind === "speech" &&
      ["question", "clarification", "proposal", "objection", "conditional"].includes(last.interaction?.intent ?? "");
    if (options.consultModel && directed && recipient && this.participantIds.includes(recipient) && recipient !== last.personaId) {
      return [recipient];
    }
    const modelId = this.activeModelId;
    const target = this.target;
    if (
      !options.consultModel ||
      this.settings.sceneDirector !== "model" ||
      !modelId ||
      !target ||
      this.participants.length < 2
    ) {
      return fallback.slice(0, 1);
    }
    this.directing = true;
    try {
      const profile = await profileRepo.get(modelId);
      const chosen = await chooseSpeakers({
        connection: target,
        modelId,
        extraParameters: profile.customParameters,
        participants: this.roster,
        descriptions: Object.fromEntries(
          this.participants.map((p) => [p.id, p.description]),
        ),
        goals: this.goalsById(),
        recentMessages: this.messages,
        label: this.labelFor,
        userName: this.userName,
        afterUserMessage: options.afterUserMessage,
        listening: this.userSilent,
        coordination: this.coordination,
        pack: this.pack,
      });
      if (chosen === null) return fallback.slice(0, 1);
      // Après un message de l'utilisateur, le silence général serait vécu
      // comme une panne : on rend la main au tour de table.
      if (chosen.length === 0) return options.afterUserMessage ? fallback.slice(0, 1) : [];
      return chosen.slice(0, 1);
    } finally {
      this.directing = false;
    }
  }

  /**
   * Le directeur peut redésigner celui qui vient de parler : le personnage se
   * répondrait alors à lui-même. La parole passe au suivant du tour de table.
   */
  private withoutRepeat(chosen: string[], fallback: string[]): string[] {
    const last = this.messages[this.messages.length - 1];
    if (
      this.participants.length < 2 ||
      last?.role !== "assistant" ||
      last.kind !== "speech" ||
      chosen[0] !== last.personaId
    ) {
      return chosen;
    }
    return fallback.filter((id) => id !== last.personaId).slice(0, 1);
  }

  private lastSpeakerId(): string | null {
    return (
      [...this.messages]
        .reverse()
        .find((m) => m.role === "assistant" && m.kind === "speech")?.personaId ??
      null
    );
  }

  /**
   * Insère un imprévu écrit par le modèle, si la scène en a besoin.
   *
   * `stagnation` : les personnages tournent en rond (voir `detectStagnation`).
   * `lull` : en mode écoute, le metteur en scène ne voit plus personne qui
   * aurait envie de parler.
   *
   * Seulement entre personnages — jamais juste après l'utilisateur, qui mène
   * alors la scène — et pas plus d'une fois toutes les
   * `TWIST_COOLDOWN_LINES` répliques. Retourne true si une didascalie a été
   * ajoutée.
   */
  private async maybeInjectTwist(
    conversationId: string,
    trigger: "stagnation" | "lull",
  ): Promise<boolean> {
    if (!this.settings.sceneTwists || this.participants.length < 2) return false;
    const last = this.messages[this.messages.length - 1];
    if (!last || last.role !== "assistant" || last.kind !== "speech") return false;
    if (linesSinceNarration(this.messages) < TWIST_COOLDOWN_LINES) return false;
    if (
      trigger === "stagnation" &&
      !detectStagnation(this.messages, [
        this.userName,
        ...this.participants.map((p) => p.name),
      ])
    ) {
      return false;
    }
    const text = await this.inventTwist(conversationId, null);
    if (
      !text ||
      this.turnAborted ||
      this.currentConversationId !== conversationId ||
      this.queuedMessage ||
      this.pendingSceneActions.length
    ) {
      return false;
    }
    return (await this.addNarration(conversationId, text, "assistant")) !== null;
  }

  /** Demande un imprévu au modèle ; null s'il n'a rien d'utilisable. */
  private async inventTwist(
    conversationId: string,
    theme: TwistTheme | null,
  ): Promise<string | null> {
    const target = this.target;
    const modelId = this.activeModelId;
    const conv = this.conversationById(conversationId);
    if (!target || !modelId || !conv) return null;

    this.directing = true;
    try {
      const profile = await profileRepo.get(modelId);
      return await inventSceneTwist({
        connection: target,
        modelId,
        participants: this.participants.map((p) => ({
          name: p.name,
          description: p.description,
        })),
        sceneDescription: conv.sceneDescription,
        summary: this.memoryDigestFor(conv),
        recentMessages: this.messages,
        label: this.labelFor,
        userName: this.userName,
        extraParameters: profile.customParameters,
        pack: this.pack,
        theme,
        objectives: this.objectivesDigest(conv, this.participants.map((p) => p.id)),
      });
    } finally {
      this.directing = false;
    }
  }

  /**
   * Imprévu réclamé par l'utilisateur (🎲). Contrairement à l'imprévu
   * spontané, il n'attend ni l'enlisement ni le délai entre deux didascalies :
   * c'est une demande, pas une suggestion. Pendant qu'un personnage parle, il
   * est mis en file comme une entrée en scène, sans couper le mode écoute.
   */
  async triggerTwist(theme: TwistTheme): Promise<void> {
    const conv = this.currentConversation;
    if (!conv || this.participantIds.length === 0) return;
    if (!this.target) {
      this.errorBanner = t().app.noConnection;
      return;
    }
    if (!this.activeModelId) {
      this.errorBanner = t().app.noModel;
      return;
    }
    if (!this.userHasFloor) {
      if (this.pendingSceneActions.some((action) => action.kind === "twist")) return;
      this.pendingSceneActions = [...this.pendingSceneActions, { kind: "twist", theme }];
      this.notice = t().app.twistWillHappen;
      return;
    }
    this.cancelIdleChatter();
    this.errorBanner = null;
    await this.withTurn(async () => {
      const text = await this.inventTwist(conv.id, theme);
      if (this.currentConversationId !== conv.id) return;
      if (!text) {
        this.notice = t().app.twistFailed;
        return;
      }
      await this.addNarration(conv.id, text, "assistant");
      await this.titleFromFirstMessage(conv, text);
      // Un imprévu réclamé appelle une réaction : le metteur en scène choisit
      // qui réagit, mais n'a pas le droit de laisser la scène muette.
      const fallback = planContinuation(this.roster, this.lastSpeakerId());
      const chosen = await this.decideSpeakers(fallback, {
        afterUserMessage: true,
        consultModel: true,
      });
      const first = chosen[0] ?? fallback[0];
      if (!first || this.turnAborted) return;
      await this.playTurn(
        conv.id,
        [first],
        () => describeSceneEvent(this.userName, this.pack),
        true,
      );
    });
  }

  /** Consigne de destinataire à donner à chaque locuteur du tour. */
  private addressingFor(plan: SpeakerPlan): (speakerId: string) => string {
    return (speakerId) =>
      describeAddressing(plan, this.roster, speakerId, this.userName, this.pack);
  }

  /**
   * Verrou de la scène : un seul tour à la fois, quelle qu'en soit l'origine —
   * message, didascalie, régénération, reprise après silence.
   *
   * Il ne suffit pas de tester `streaming` : entre deux locuteurs d'un même
   * tour, pendant la consultation du metteur en scène ou pendant l'analyse
   * émotionnelle, plus personne n'écrit alors que le tour n'est pas fini. Deux
   * tours lancés dans cet intervalle se chevauchaient, écrivaient tous deux
   * dans le même flux de streaming, et rendaient la conversation incohérente.
   *
   * Retourne false si la scène était déjà occupée : l'appelant décide alors
   * quoi faire de ce qu'il voulait jouer.
   */
  private async withTurn(body: () => Promise<void>): Promise<boolean> {
    if (this.turnInProgress) return false;
    this.turnInProgress = true;
    this.turnAborted = false;
    this.sceneSettled = false;
    try {
      await body();
    } catch (error) {
      this.errorBanner = String(error);
      this.turnAborted = true;
    } finally {
      this.pendingSpeakerIds = [];
      this.autonomousTurn = false;
      this.turnInProgress = false;
      // C'est seulement maintenant que la parole revient à l'utilisateur.
      this.releaseFloor();
    }
    return true;
  }

  /** Déroulé d'un tour. À n'appeler que sous le verrou de `withTurn`. */
  private async playTurn(
    conversationId: string,
    speakerIds: string[],
    addressing: (speakerId: string) => string,
    fixedSpeakers = false,
  ): Promise<void> {
    // Pré-vol : le tour qui franchit le seuil profite déjà de la compression,
    // au lieu de retraiter une dernière fois tout l'historique devenu lourd.
    await this.maybeSummarize(conversationId);
    const completed = await this.playRound(conversationId, speakerIds, addressing, fixedSpeakers);
    this.pendingSpeakerIds = [];
    if (!completed) this.turnAborted = true;
    if (completed) await this.playAutoRounds(conversationId);
    await this.runPostTurnTasks(conversationId);
  }

  /**
   * Fait parler les personnages l'un après l'autre : une requête par locuteur,
   * chacun voyant les répliques de ceux qui viennent de passer.
   */
  private async runTurns(
    conversationId: string,
    speakerIds: string[],
    addressing: (speakerId: string) => string,
    autonomous = false,
    fixedSpeakers = false,
  ): Promise<void> {
    await this.withTurn(async () => {
      this.autonomousTurn = autonomous;
      await this.playTurn(conversationId, speakerIds, addressing, fixedSpeakers);
    });
  }

  /** Un passage de parole ; retourne false si le tour a été interrompu. */
  private async playRound(
    conversationId: string,
    speakerIds: string[],
    addressing: (speakerId: string) => string,
    fixedSpeakers = false,
  ): Promise<boolean> {
    await this.recordLastInteraction(conversationId);
    // Avant la première réplique d'une scène, ou à l'arrivée d'un personnage :
    // chacun reçoit ce qu'il veut, pour avoir une raison d'agir.
    await this.ensureObjectives(conversationId);
    if (this.turnAborted || this.currentConversationId !== conversationId) return false;
    // The list gives a reply budget, not a predetermined speaking order.
    for (let step = 0; step < speakerIds.length; step++) {
      if (this.turnAborted || this.currentConversationId !== conversationId) return false;
      if (this.queuedMessage || this.pendingSceneActions.length) return true;
      // Avant de choisir qui parle : si la scène tourne en rond, un imprévu
      // change la donne, et le metteur en scène le voit déjà.
      let twisted = fixedSpeakers ? false : await this.maybeInjectTwist(conversationId, "stagnation");
      if (this.turnAborted || this.currentConversationId !== conversationId) return false;
      if (this.queuedMessage || this.pendingSceneActions.length) return true;
      const fallback = step === 0 ? speakerIds : planContinuation(this.roster, this.lastSpeakerId());
      const last = this.messages[this.messages.length - 1];
      const chosen = fixedSpeakers ? [speakerIds[step]] : this.withoutRepeat(await this.decideSpeakers(fallback, {
        afterUserMessage: step === 0 && last?.role === "user" && last.kind === "speech",
        consultModel: true,
      }), fallback);
      if (this.turnAborted || this.currentConversationId !== conversationId) return false;
      if (this.queuedMessage || this.pendingSceneActions.length) return true;
      // Personne n'a envie de parler alors que l'utilisateur écoute : plutôt
      // qu'une réplique forcée sur un sujet mort, quelque chose arrive.
      if (!fixedSpeakers && !twisted && chosen.length === 0 && this.userSilent && this.autonomousTurn) {
        twisted = await this.maybeInjectTwist(conversationId, "lull");
        if (this.turnAborted || this.currentConversationId !== conversationId) return false;
        if (this.queuedMessage || this.pendingSceneActions.length) return true;
      }
      // Explicit listening mode keeps its continuous one-line-at-a-time behavior.
      const speakerId = this.userSilent && this.autonomousTurn
        ? chosen.find((id) => id !== this.lastSpeakerId()) ?? fallback[0]
        // Un imprévu appelle une réaction, même si le metteur en scène hésite.
        : chosen[0] ?? (twisted ? fallback[0] : undefined);
      if (!speakerId) {
        this.sceneSettled = true;
        return true;
      }
      this.pendingSpeakerIds = [speakerId];
      const conv = this.conversationById(conversationId);
      const speaker = this.personaById(speakerId);
      if (!conv || !speaker) continue;
      if (!this.target) {
        this.errorBanner = t().app.noConnection;
        return false;
      }
      const modelId = this.activeModelId;
      if (!modelId) {
        this.errorBanner = t().app.noModel;
        return false;
      }
      const done = await this.generateReply(
        conv,
        speaker,
        modelId,
        twisted ? describeSceneEvent(this.userName, this.pack) :
          step === 0 || fixedSpeakers ? addressing(speakerId) :
          this.userSilent ? this.pack.scene.userSilentTurn(this.userName) : describeAutonomousTurn(this.userName, this.pack),
      );
      if (!done) return false;
    }
    return true;
  }

  /**
   * Échanges automatiques entre personnages, une fois l'utilisateur servi.
   * Trois garde-fous : le nombre de tours réglé, le plafond dur
   * `MAX_CONSECUTIVE_AI_TURNS` par personnage, et l'annulation manuelle.
   */
  private async playAutoRounds(conversationId: string): Promise<void> {
    const rounds = clampAutoRounds(this.settings.sceneAutoRounds);
    if (this.sceneSettled || this.userSilent || this.idlePaused || rounds <= 0 || this.participants.length < 2) return;
    // Un message écrit pendant qu'on répondait à l'utilisateur attend déjà son
    // tour : lui faire regarder les personnages bavarder entre eux avant de le
    // lire serait précisément l'attente qu'on cherche à supprimer.
    if (this.queuedMessage) return;
    // À partir d'ici l'utilisateur a été servi : ce qui suit lui appartient
    // moins qu'à la scène, et il peut le couper court.
    this.autonomousTurn = true;
    for (let round = 0; round < rounds; round++) {
      if (this.sceneSettled || this.userSilent || this.idlePaused || this.turnAborted || this.queuedMessage || !this.canContinueScene) break;
      const order = planContinuation(this.roster, this.lastSpeakerId());
      if (order.length === 0) break;
      // Le plafond peut tomber en cours de tour : on tronque à ce qui reste.
      const budget =
        this.participants.length * MAX_CONSECUTIVE_AI_TURNS -
        this.consecutiveAiTurns;
      if (budget <= 0) break;
      const completed = await this.playRound(
        conversationId,
        order.slice(0, budget),
        () => describeAutonomousTurn(this.userName, this.pack),
      );
      this.pendingSpeakerIds = [];
      if (!completed) {
        this.turnAborted = true;
        break;
      }
    }
  }

  /** Persist semantics before anyone else reacts, including the final reply. */
  private async recordLastInteraction(conversationId: string): Promise<void> {
    if (this.participants.length < 2 || this.currentConversationId !== conversationId) return;
    const message = this.messages[this.messages.length - 1];
    const target = this.target;
    const modelId = this.activeModelId;
    if (!message || message.interaction || !target || !modelId ||
      message.status !== "complete" || message.kind !== "speech") return;
    // Un aparté seul n'a été entendu de personne : il n'engage à rien.
    if (!publicText(message.content).trim()) return;
    const attempt = `${message.id}:${message.content}`;
    if (this.interactionAttempts.has(attempt)) return;
    this.interactionAttempts.add(attempt);
    this.directing = true;
    try {
      const profile = await profileRepo.get(modelId);
      const interaction = await analyzeInteraction({
        connection: target, modelId, message,
        history: this.messages.slice(0, -1), participants: this.roster,
        userName: this.userName, pack: this.pack, extraParameters: profile.customParameters,
        contextTokens: this.contextBudgetFor(modelId, profile.contextWindow).tokens,
      });
      if (!interaction || this.currentConversationId !== conversationId ||
        !this.messages.some((m) => m.id === message.id && m.content === message.content && m.status === "complete")) return;
      await messageRepo.saveInteraction(message, interaction);
      this.messages = this.messages.map((m) => m.id === message.id
        ? { ...m, interaction, addressee: interaction.addresseeId } : m);
    } finally {
      this.directing = false;
    }
  }

  /** Retourne true si la réponse s'est terminée normalement. */
  private async generateReply(
    conv: Conversation,
    speaker: Persona,
    modelId: string,
    addressing: string | null = null,
  ): Promise<boolean> {
    const target = this.target;
    if (!target) {
      this.errorBanner = t().app.noConnection;
      return false;
    }
    // Contexte temporel calculé avant de toucher lastInteractionAt.
    const now = new Date();
    const temporal = buildTemporalContext(now, conv.lastInteractionAt, this.pack);

    // Décroissance appliquée à la lecture, persistée.
    let state: EmotionalState | null = null;
    if (this.settings.emotionEnabled) {
      const stored =
        (await emotionRepo.get(speaker.id)) ?? neutralState(speaker.id, now);
      state = applyDecay(stored, now, temporal.dayPeriod);
      await emotionRepo.save(state);
      this.emotionalStates = { ...this.emotionalStates, [speaker.id]: state };
    }

    const others = this.participants.filter((p) => p.id !== speaker.id);
    const otherNames = others.map((p) => p.name);
    // Ceux qui ont parlé puis sont sortis : leurs répliques restent dans
    // l'historique. Sans les nommer comme absents, le locuteur continue de
    // leur répondre — et s'il reste seul, leurs lignes passeraient même pour
    // les siennes.
    const departedNames = [
      ...new Set(
        this.messages
          .filter(
            (m) =>
              m.role === "assistant" &&
              m.kind === "speech" &&
              m.personaId &&
              m.personaId !== speaker.id &&
              !this.participantIds.includes(m.personaId),
          )
          .map((m) => this.labelFor(m)),
      ),
    ].filter((name) => name !== speaker.name && !otherNames.includes(name));
    const scene: SceneInput | null =
      otherNames.length > 0 || departedNames.length > 0
        ? {
            speakerId: speaker.id,
            speakerName: speaker.name,
            speakerGender: speaker.gender,
            otherNames,
            // Le trombinoscope partage seulement l'identité publique courte :
            // le prompt interne, les traits et l'état émotionnel restent propres
            // à chaque personnage.
            others: others.map((p) => ({
              name: p.name,
              gender: p.gender,
              description: p.description,
            })),
            departedNames,
            userGender: this.settings.userGender,
            label: this.labelFor,
            addresseeLabel: this.addresseeLabelFor(speaker.id),
            userLabel: this.userName,
            addressing,
          }
        : null;

    const profile = await profileRepo.get(modelId);
    // Le personnage ne connaît que ce qui s'est dit en sa présence.
    const knowledge = knowledgeFor(
      this.messages,
      this.presenceSpans,
      speaker.id,
      conv.summaryThroughMessageId,
    );
    const recent = knowledge.recent;
    // Ce que ce personnage sait de la mémoire : les faits établis devant lui,
    // et l'état de la scène s'il a assisté à tout ce qu'elle couvre.
    const memory = conv.memory
      ? {
          facts: factsKnownBy(conv.memory.facts, knowledge.seenIds),
          state: knowledge.stateKnown ? conv.memory.state : [],
          threads: knowledge.stateKnown ? conv.memory.threads : [],
        }
      : null;

    // Ce à quoi le personnage réagit : dernier bloc non signé de lui. Cette
    // évaluation précède la génération pour affecter la réplique en cours.
    const transcript = renderTranscript(
      recent,
      speaker.id,
      this.labelFor,
      this.addresseeLabelFor(speaker.id),
      this.pack,
    );
    const precedingTurn =
      [...transcript].reverse().find((m) => m.role === "user")?.content ?? "";
    let immediateReaction: EmotionalReaction | null = null;
    if (
      state &&
      this.settings.emotionAnalysisEnabled &&
      precedingTurn.trim().length > 0
    ) {
      const assessment = await assessEmotionalReaction(
        target,
        modelId,
        speaker,
        state,
        precedingTurn,
        profile.customParameters,
        this.pack,
        conv.sceneDescription,
        knownContextFor(
          memory ? memoryDigest(memory.facts, memory.state, this.pack) : null,
          transcript,
          speaker.name,
          this.pack,
        ),
      );
      state = assessment.state;
      immediateReaction = assessment.reaction;
      this.emotionalStates = {
        ...this.emotionalStates,
        [speaker.id]: assessment.state,
      };
    }
    this.emotionalReactions = {
      ...this.emotionalReactions,
      [speaker.id]: immediateReaction,
    };

    // Rappel factuel de l'état du tour : qui a parlé en dernier, à qui, et
    // depuis combien de temps l'utilisateur s'est tu.
    const lastSpoken = [...recent]
      .reverse()
      .find((m) => m.kind === "speech" && m.id !== undefined && m.content.trim());
    const turnContext = describeLastTurn(
      {
        lastSpeakerName: lastSpoken ? this.labelFor(lastSpoken) : null,
        lastAddresseeName: lastSpoken
          ? this.addresseeLabelFor(speaker.id)(lastSpoken)
          : null,
        userName: this.userName,
        userSilentTurns: this.consecutiveAiTurns,
        departedNames,
      },
      this.pack,
    );
    if (scene && turnContext) {
      scene.addressing = [turnContext, scene.addressing].filter(Boolean).join("\n");
    }


    // Les personnages se répondent en boucle : la requête se clôt sur une
    // consigne de relance. Jamais juste après l'utilisateur ou un imprévu, qui
    // apportent déjà du neuf.
    const lastMessage = this.messages[this.messages.length - 1];
    const stagnation =
      scene && lastMessage?.role === "assistant" && lastMessage.kind === "speech"
        ? detectStagnation(this.messages, [
            this.userName,
            ...this.participants.map((p) => p.name),
          ])
        : null;

    // De temps en temps, une invitation à l'aparté — jamais deux de suite :
    // un aparté par scène qui revient en boucle n'amuse plus personne.
    const asideNudge =
      Boolean(scene && otherNames.length > 0) &&
      !this.messages.slice(-ASIDE_NUDGE_SPACING).some((m) => countAsides(m.content) > 0) &&
      Math.random() < ASIDE_NUDGE_CHANCE;

    const contextTokens = this.contextBudgetFor(modelId, profile.contextWindow).tokens;
    // La longueur choisie dans la fiche du personnage est une vraie limite,
    // jamais un simple indice visuel. Elle réserve la même place dans le prompt
    // que celle demandée au serveur.
    const replyTokenBudget = effectiveMaxOutputTokens(speaker.maxOutputTokens);
    const assembled = assemblePrompt({
      persona: speaker,
      userName: this.userName,
      userGender: this.settings.userGender,
      state,
      immediateReaction,
      temporal,
      memory,
      archive: knowledge.archive,
      coordination: scene ? this.coordinationFrom(knowledge.seen) : undefined,
      stagnation,
      asideNudge,
      recentMessages: recent,
      missedEarlier: knowledge.missedSome,
      sceneDescription: conv.sceneDescription,
      objective: this.objectivesInPlay
        ? activeObjective(this.conversationById(conv.id)?.objectives ?? conv.objectives, speaker.id)
        : null,
      contextTokens,
      reserveOutputTokens: replyTokenBudget,
      scene,
      pack: this.pack,
    });
    if (assembled.error) {
      this.errorBanner = assembled.error;
      return false;
    }
    this.lastPromptTokens = assembled.estimatedTokens;
    this.lastPromptContextTokens = contextTokens;
    this.lastReplyTokenBudget = replyTokenBudget;

    const body = buildRequestBody({
      connection: target,
      modelId,
      messages: assembled.messages,
      persona: speaker,
      profile,
      stream: true,
      temperatureOverride: this.temperatureOverride ?? undefined,
      maxTokensOverride: replyTokenBudget,
    });
    if (scene) {
      // Garde-fou principal contre l'usurpation d'un autre personnage.
      body.stop = speakerStopSequences(otherNames, this.userName, this.pack);
    }

    if (this.turnAborted || this.currentConversationId !== conv.id) return false;

    // Le ton affiché de la bulle : la réaction immédiate si elle a été
    // évaluée, sinon l'humeur de fond, plus discrète.
    const reaction: MessageReaction | null = immediateReaction
      ? { mood: immediateReaction.mood, intensity: immediateReaction.intensity }
      : state
        ? { mood: state.mood, intensity: 0.3 }
        : null;
    const assistantMessage = await messageRepo.create(
      conv.id,
      "assistant",
      "",
      "streaming",
      { id: speaker.id, name: speaker.name },
      "speech",
      null,
      reaction,
    );
    if (this.turnAborted || this.currentConversationId !== conv.id) {
      await messageRepo.remove(assistantMessage.id);
      return false;
    }
    this.messages = [...this.messages, assistantMessage];
    this.pendingSpeakerIds = [];
    this.streaming = true;
    this.streamingContent = "";
    this.streamingPersonaId = speaker.id;
    const requestId = newId();
    this.streamRequestId = requestId;

    const completed = await new Promise<boolean>((resolve) => {
      let settled = false;
      let rawContent = "";
      // Le texte reçu est montré au rythme de la lecture : la scène ne va
      // jamais plus vite que celui qui la lit.
      const revealer = createRevealer((visible) => {
        this.streamingContent = visible;
        this.messages = this.messages.map((message) =>
          message.id === assistantMessage.id
            ? { ...message, content: visible }
            : message,
        );
      }, REVEAL_CHARS_PER_SECOND[this.settings.revealSpeed]);
      this.activeReveal = revealer;
      const finalize = async (status: "complete" | "cancelled" | "error") => {
        if (settled) return;
        settled = true;
        // Une fin de flux, une annulation ou une erreur montre tout ce qui a
        // été reçu avant de clore le message.
        revealer.skip();
        revealer.stop();
        if (this.activeReveal === revealer) this.activeReveal = null;
        const raw = rawContent;
        const content = limitGestures(
          scene
            ? cleanSpeakerReply(
                raw,
                speaker.name,
                [...otherNames, ...departedNames],
                this.userName,
              )
            : raw,
        );
        // À qui le personnage vient de parler, figé une fois pour toutes.
        const addressee = scene
          ? (detectAddressee(publicText(content), [
              { id: USER_ADDRESSEE, name: this.userName },
              ...others.map((p) => ({ id: p.id, name: p.name })),
            ])?.id ?? null)
          : null;
        this.streaming = false;
        this.streamRequestId = null;
        this.streamingPersonaId = null;
        this.streamingContent = "";
        if (status === "error" && !content) {
          // Aucune réponse partielle : retirer le message vide.
          await messageRepo.remove(assistantMessage.id);
          this.messages = this.messages.filter((m) => m.id !== assistantMessage.id);
          resolve(false);
          return;
        }
        await messageRepo.update(assistantMessage.id, content, status, addressee);
        this.messages = this.messages.map((m) =>
          m.id === assistantMessage.id ? { ...m, content, status, addressee } : m,
        );
        const touchedAt = await conversationRepo.touch(conv.id);
        this.conversations = this.conversations
          .map((c) =>
            c.id === conv.id
              ? { ...c, lastInteractionAt: touchedAt, updatedAt: touchedAt }
              : c,
          )
          .sort(
            (a, b) =>
              (b.lastInteractionAt ?? b.updatedAt).localeCompare(
                a.lastInteractionAt ?? a.updatedAt,
              ),
          );

        resolve(status === "complete" && content.trim().length > 0);
      };

      streamChat(target, requestId, body, {
        onDelta: (delta) => {
          rawContent += delta;
          revealer.update(limitGestures(rawContent, { streaming: true }));
        },
        // Le flux est fini, pas la lecture : le tour attend que tout soit affiché.
        onDone: () => void revealer.drain().then(() => finalize("complete")),
        onCancelled: () => void finalize("cancelled"),
        onError: (message) => {
          this.errorBanner = message;
          this.connected = message.includes("connecter") ? false : this.connected;
          void finalize("error");
        },
      }).catch((e) => {
        this.errorBanner = String(e);
        void finalize("error");
      });
    });
    if (completed) await this.recordLastInteraction(conv.id);
    return completed;
  }

  /**
   * Tâche annexe jouée une fois le tour terminé et le serveur libre. L'analyse
   * émotionnelle a déjà eu lieu avant chaque réplique ; il ne reste que le résumé.
   */
  private async runPostTurnTasks(conversationId: string): Promise<void> {
    await this.maybeSummarize(conversationId);
  }

  /** Version texte de la mémoire, pour les tâches annexes (critique, imprévus). */
  memoryDigestFor(conv: Conversation): string | null {
    return conv.memory ? memoryDigest(conv.memory.facts, conv.memory.state, this.pack) : null;
  }

  /** Messages pas encore versés dans la mémoire de la conversation affichée. */
  get memoryBacklog(): number {
    const conv = this.currentConversation;
    if (!conv) return 0;
    const pending = uncoveredMessages(this.messages, conv.summaryThroughMessageId).length;
    return Math.max(0, pending - KEEP_RECENT_MESSAGES);
  }

  /**
   * Les objectifs n'en font pas partie : la copie remise ici a souvent été
   * prise avant un appel au modèle. Ils ne changent que par `storeObjectives`.
   */
  private replaceConversation(updated: Conversation): void {
    this.conversations = this.conversations.map((c) =>
      c.id === updated.id ? { ...updated, objectives: c.objectives } : c,
    );
  }

  /**
   * Verse en mémoire les messages en attente. `fromScratch` refait tout le
   * registre depuis les messages d'origine, en gardant les faits saisis,
   * corrigés ou épinglés à la main.
   */
  async regenerateSummary(
    conversationId: string | null = this.currentConversationId,
    fromScratch = true,
  ): Promise<void> {
    if (!conversationId || this.summarizing) return;
    if (this.turnInProgress) {
      this.notice = t().app.waitBeforeRebuildingMemory;
      return;
    }
    const conv = this.conversationById(conversationId);
    const modelId = this.activeModelId;
    const target = this.target;
    if (!conv || !modelId || !target) {
      this.notice = t().app.cannotRebuildMemoryOffline;
      return;
    }
    const messages = await messageRepo.list(conversationId);
    if (messages.length <= KEEP_RECENT_MESSAGES) {
      this.notice = t().app.memoryAppearsLater(KEEP_RECENT_MESSAGES);
      return;
    }
    const profile = await profileRepo.get(modelId);
    const contextTokens = this.contextBudgetFor(modelId, profile.contextWindow).tokens;
    this.summarizing = true;
    this.summaryPendingMessages = Math.min(
      MAX_MEMORY_BATCH,
      messages.length - KEEP_RECENT_MESSAGES,
    );
    try {
      const outcome = await rebuildMemory(
        target,
        modelId,
        conv,
        messages,
        this.labelFor,
        profile.customParameters,
        this.pack,
        ({ remainingMessages }) => {
          this.summaryPendingMessages = remainingMessages;
        },
        { contextTokens, fromScratch: fromScratch || memoryNeedsMigration(conv) },
      );
      if (!outcome.ok) {
        const reason = outcome.reason?.replace(/[.\s]+$/, "");
        this.notice = reason
          ? t().app.memoryRebuildFailed(reason)
          : t().app.nothingOldToMemorize;
        return;
      }
      this.summaryRetryFloor.delete(conversationId);
      this.replaceConversation(outcome.conversation);
      this.notice = t().app.memoryRebuilt(outcome.conversation.memory?.facts.length ?? 0);
    } finally {
      this.summarizing = false;
      this.summaryPendingMessages = 0;
      // « Se taire » peut être activé pendant une reconstruction manuelle,
      // qui ne passe pas par withTurn et ne libère donc pas la scène elle-même.
      if (this.userSilent) this.scheduleIdleChatter();
    }
  }

  /** Un seul lot par tour, et pas de nouvelle tentative après un échec
   *  tant que la conversation n'a pas réellement avancé. */
  private async maybeSummarize(conversationId: string): Promise<void> {
    if (this.summarizing) return;
    let conv = this.conversationById(conversationId);
    const modelId = this.activeModelId;
    const target = this.target;
    if (!conv || !modelId || !target) return;
    const messages = await messageRepo.list(conversationId);
    // L'ancien résumé ne contient ni les sources des faits ni les faits perdus
    // à chaque réécriture : la mémoire repart des messages d'origine. En
    // attendant qu'elle les ait tous lus, les souvenirs retrouvés comblent le vide.
    if (memoryNeedsMigration(conv)) {
      const migrated: Conversation = {
        ...conv,
        summary: null,
        summaryThroughMessageId: null,
        memory: { version: 1, facts: [], state: [], threads: [], nextFactNumber: 1 },
      };
      await conversationRepo.update(migrated);
      this.replaceConversation(migrated);
      conv = migrated;
    }
    const uncovered = uncoveredMessages(messages, conv.summaryThroughMessageId);
    const profile = await profileRepo.get(modelId);
    const contextTokens = this.contextBudgetFor(modelId, profile.contextWindow).tokens;
    if (!needsMemoryUpdate(uncovered, contextTokens, this.settings.historyWindowMessages)) {
      return;
    }
    // Après un échec, on laisse la conversation grandir avant de réessayer :
    // retenter à chaque réplique bloquait le serveur pour rien.
    const floor = this.summaryRetryFloor.get(conversationId);
    if (floor !== undefined && uncovered.length < floor) return;

    this.summarizing = true;
    this.summaryPendingMessages = Math.min(
      MAX_MEMORY_BATCH,
      Math.max(0, uncovered.length - KEEP_RECENT_MESSAGES),
    );
    try {
      const outcome = await updateMemory(
        target,
        modelId,
        conv,
        messages,
        this.labelFor,
        profile.customParameters,
        this.pack,
        { contextTokens },
      );
      if (outcome.ok) {
        this.summaryRetryFloor.delete(conversationId);
        this.replaceConversation(outcome.conversation);
        // Le dernier chiffre décrivait le prompt d'avant ; mieux vaut attendre
        // la mesure exacte de la prochaine requête.
        this.lastPromptTokens = null;
        this.lastPromptContextTokens = contextTokens;
        this.notice = t().app.memoryUpdated(
          this.summaryPendingMessages,
          outcome.applied.added + outcome.applied.updated,
        );
        return;
      }
      // `reason: null` : il n'y avait rien à verser, ce n'est pas un incident.
      if (outcome.reason === null) return;
      const reason = outcome.reason.replace(/[.\s]+$/, "");
      this.summaryRetryFloor.set(
        conversationId,
        uncovered.length + KEEP_RECENT_MESSAGES,
      );
      this.notice = t().app.autoMemoryInterrupted(reason);
    } finally {
      this.summarizing = false;
      this.summaryPendingMessages = 0;
    }
  }

  // -------------------------------------------------------------------------
  // Mémoire de scène modifiée à la main
  // -------------------------------------------------------------------------

  /** Une mise à jour automatique en cours écraserait la modification. */
  get memoryEditable(): boolean {
    return Boolean(this.currentConversation) && !this.summarizing;
  }

  private async saveMemory(
    change: (memory: NonNullable<Conversation["memory"]> | null) => Conversation["memory"],
  ): Promise<void> {
    const conv = this.currentConversation;
    if (!conv || this.summarizing) return;
    const updated: Conversation = { ...conv, memory: change(conv.memory) };
    await conversationRepo.update(updated);
    this.replaceConversation(updated);
  }

  async addMemoryFact(text: string, category: MemoryCategory, pinned = true): Promise<void> {
    if (!text.trim()) return;
    await this.saveMemory((memory) =>
      addUserFact(memory, text, category, new Date().toISOString(), pinned),
    );
  }

  async updateMemoryFact(
    id: string,
    changes: { text?: string; category?: MemoryCategory },
  ): Promise<void> {
    await this.saveMemory((memory) =>
      memory ? editFact(memory, id, changes, new Date().toISOString()) : memory,
    );
  }

  async setMemoryFactPinned(id: string, pinned: boolean): Promise<void> {
    await this.saveMemory((memory) =>
      memory ? setFactPinned(memory, id, pinned, new Date().toISOString()) : memory,
    );
  }

  async deleteMemoryFact(id: string): Promise<void> {
    await this.saveMemory((memory) => (memory ? removeFact(memory, id) : memory));
  }

  // -------------------------------------------------------------------------
  // Objectifs de scène
  // -------------------------------------------------------------------------

  /** Les objectifs ne jouent qu'à plusieurs : seul, le personnage suit l'utilisateur. */
  get objectivesInPlay(): boolean {
    return this.settings.sceneObjectives && this.participants.length > 1;
  }

  /** But de chaque personnage présent, pour le metteur en scène. */
  private goalsById(): Record<string, string | null> | undefined {
    const conv = this.currentConversation;
    if (!conv || !this.objectivesInPlay) return undefined;
    return Object.fromEntries(
      this.participants.map((p) => [p.id, activeObjective(conv.objectives, p.id)?.goal ?? null]),
    );
  }

  /**
   * « Anna veut : … (cache : …) », une ligne par personnage, ou null. Avec des
   * verdicts, chaque ligne dit aussi ce que l'objectif est devenu.
   */
  private objectivesDigest(
    conv: Conversation,
    personaIds: string[],
    verdicts: readonly GoalVerdict[] | null = null,
  ): string | null {
    const lines = this.judgedGoals(conv, personaIds).map((goal) => {
      const line = this.pack.objectives.goalLine(goal.name, goal.goal, goal.secret);
      const verdict = verdicts?.find((v) => v.personaId === goal.personaId);
      return verdict ? line + this.pack.verdicts.outcomeSuffix(verdict.outcome, verdict.secretOut) : line;
    });
    return lines.length ? lines.join("\n") : null;
  }

  private async storeObjectives(conversationId: string, objectives: SceneObjective[]): Promise<void> {
    await conversationRepo.setObjectives(conversationId, objectives);
    this.conversations = this.conversations.map((c) =>
      c.id === conversationId ? { ...c, objectives } : c,
    );
  }

  /**
   * Écrit les objectifs des personnages présents qui n'en ont pas encore.
   * `force` : l'utilisateur redemande tout, y compris ce qu'il avait corrigé.
   * Retourne false si le modèle n'a rien donné d'utilisable.
   */
  private async ensureObjectives(conversationId: string, force = false): Promise<boolean> {
    if (!this.objectivesInPlay || this.currentConversationId !== conversationId) return true;
    const conv = this.conversationById(conversationId);
    const target = this.target;
    const modelId = this.activeModelId;
    if (!conv || !target || !modelId) return false;
    const presentIds = this.participants.map((p) => p.id);
    const forIds = force ? presentIds : missingObjectives(conv.objectives, presentIds);
    if (forIds.length === 0) return true;
    // Même distribution, même échec : on attend qu'elle change, ou qu'on le redemande.
    const attemptKey = [...forIds].sort().join(",");
    if (!force && this.objectiveAttempts.get(conversationId) === attemptKey) return false;

    this.plotting = true;
    try {
      const profile = await profileRepo.get(modelId);
      const drafts = await inventObjectives({
        connection: target,
        modelId,
        cast: this.participants,
        forIds,
        existing: conv.objectives,
        sceneDescription: conv.sceneDescription,
        summary: this.memoryDigestFor(conv),
        recentMessages: this.messages,
        label: this.labelFor,
        userName: this.userName,
        extraParameters: profile.customParameters,
        pack: this.pack,
      });
      if (drafts.length === 0) {
        this.objectiveAttempts.set(conversationId, attemptKey);
        return false;
      }
      this.objectiveAttempts.delete(conversationId);
      // Relu après l'appel : l'utilisateur a pu corriger un objectif entre-temps.
      const latest = this.conversationById(conversationId)?.objectives ?? conv.objectives;
      await this.storeObjectives(
        conversationId,
        mergeObjectives(latest, drafts, new Date().toISOString(), force),
      );
      return true;
    } finally {
      this.plotting = false;
    }
  }

  /** Corrige l'objectif d'un personnage ; un but vide signifie « aucun ». */
  async updateObjective(personaId: string, goal: string, secret: string): Promise<void> {
    const conv = this.currentConversation;
    if (!conv) return;
    const now = new Date().toISOString();
    const previous = conv.objectives.find((o) => o.personaId === personaId);
    const next: SceneObjective = {
      personaId,
      goal: goal.trim().slice(0, MAX_OBJECTIVE_CHARS),
      secret: secret.trim().slice(0, MAX_OBJECTIVE_CHARS) || null,
      origin: "user",
      createdAt: previous?.createdAt || now,
      updatedAt: now,
    };
    await this.storeObjectives(conv.id, [
      ...conv.objectives.filter((o) => o.personaId !== personaId),
      next,
    ]);
  }

  /** Redistribue tous les objectifs des présents, même ceux corrigés à la main. */
  async regenerateObjectives(): Promise<void> {
    const conv = this.currentConversation;
    if (!conv || !this.objectivesInPlay || !this.userHasFloor) return;
    if (!this.target) {
      this.errorBanner = t().app.noConnection;
      return;
    }
    if (!this.activeModelId) {
      this.errorBanner = t().app.noModel;
      return;
    }
    await this.withTurn(async () => {
      const ok = await this.ensureObjectives(conv.id, true);
      if (!ok) this.notice = t().app.objectivesFailed;
    });
  }

  /** Annule la réponse en cours et abandonne les tours restants. */
  async cancelGeneration(): Promise<void> {
    if (this.userSilent) this.reclaimFloor();
    this.cancelIdleChatter();
    this.turnAborted = true;
    this.pendingSpeakerIds = [];
    this.skipReveal();
    if (this.streamRequestId) {
      await cancelStream(this.streamRequestId);
    }
  }

  /** Affiche d'un coup la fin de la réplique en cours. */
  skipReveal(): void {
    this.activeReveal?.skip();
  }

  async regenerate(): Promise<void> {
    if (this.streaming || this.turnInProgress) return;
    const conv = this.currentConversation;
    if (!conv) return;
    const last = this.messages[this.messages.length - 1];
    // Un imprévu n'a pas de locuteur à faire rejouer.
    if (!last || last.role !== "assistant" || last.kind !== "speech") return;
    const speaker =
      this.personaById(last.personaId) ?? this.activePersona;
    if (!speaker) return;
    const modelId = this.activeModelId;
    if (!modelId) return;
    // Tout se joue sous le verrou, suppression comprise : régénérer retirait
    // la dernière réplique sans tenir la scène, et un tour lancé entre-temps
    // repartait d'un historique amputé.
    await this.withTurn(async () => {
      await messageRepo.remove(last.id);
      this.messages = this.messages.slice(0, -1);
      // Le personnage régénère sa réplique dans le même contexte d'adresse ;
      // aucun tour automatique ne doit s'enchaîner sur une simple régénération.
      const lastUser = [...this.messages]
        .reverse()
        .find((m) => m.role === "user" && m.kind === "speech");
      const previous = this.messages[this.messages.length - 1];
      const addressing = previous?.kind === "narration"
        ? this.narrationAddressing(previous, speaker)
        : lastUser
        ? this.addressingFor(planSpeakers(lastUser.content, this.roster, null))(
            speaker.id,
          )
        : describeAutonomousTurn(this.userName, this.pack);
      await this.playRound(conv.id, [speaker.id], () => addressing, true);
      this.pendingSpeakerIds = [];
      await this.runPostTurnTasks(conv.id);
    });
  }

  /**
   * Consigne d'une réplique rejouée juste après une didascalie. L'historique
   * ne dit pas si elle annonçait une entrée : un personnage nommé par la
   * didascalie et qui n'a encore rien dit vient forcément d'arriver.
   */
  private narrationAddressing(narration: Message, speaker: Persona): string {
    const entering =
      narration.content.toLowerCase().includes(speaker.name.toLowerCase()) &&
      !this.messages.some((m) => m.kind === "speech" && m.personaId === speaker.id);
    return entering
      ? describeOwnEntrance(speaker.name, this.pack)
      : describeSceneEvent(this.userName, this.pack);
  }

  /** Modifie le dernier message utilisateur et rejoue le tour complet. */
  async editLastUserMessage(newContent: string): Promise<void> {
    if (!this.userHasFloor || !newContent.trim()) return;
    const conv = this.currentConversation;
    if (!conv) return;
    const lastUser = [...this.messages]
      .reverse()
      .find((m) => m.role === "user" && m.kind === "speech");
    if (!lastUser) return;
    const content = newContent.trim();
    const plan = planSpeakers(content, this.roster, this.composerTargetId, this.pack);
    const addressee = plan.reason !== "all" && plan.personaIds.length === 1 ? plan.personaIds[0] : null;
    await this.withTurn(async () => {
      await messageRepo.removeAfter(conv.id, lastUser);
      await messageRepo.update(lastUser.id, content, "complete", addressee);
      // A long autonomous exchange may already have put the edited message
      // and the deleted replies into memory. Facts drawn from them go, and
      // the boundary moves back before the edited message.
      const editedIndex = this.messages.findIndex((m) => m.id === lastUser.id);
      const boundaryIndex = this.messages.findIndex((m) => m.id === conv.summaryThroughMessageId);
      if (conv.memory || conv.summary || boundaryIndex >= editedIndex) {
        const surviving = new Set(this.messages.slice(0, Math.max(0, editedIndex)).map((m) => m.id));
        const updated: Conversation = {
          ...conv,
          summary: null,
          summaryThroughMessageId:
            boundaryIndex >= editedIndex
              ? (this.messages[editedIndex - 1]?.id ?? null)
              : conv.summaryThroughMessageId,
          memory: conv.memory ? rewindMemory(conv.memory, surviving) : null,
        };
        await conversationRepo.update(updated);
        this.replaceConversation(updated);
        this.summaryRetryFloor.delete(conv.id);
      }
      if (this.currentConversationId !== conv.id) return;
      const index = this.messages.findIndex((m) => m.id === lastUser.id);
      this.messages = this.messages.slice(0, index + 1)
        .map((m) => m.id === lastUser.id ? { ...m, content, interaction: null, addressee } : m);
      this.interactionAttempts.delete(`${lastUser.id}:${lastUser.content}`);
      await this.playTurn(conv.id, plan.personaIds, this.addressingFor(plan), plan.reason !== "all");
    });
  }

  // -------------------------------------------------------------------------
  // Personas
  // -------------------------------------------------------------------------

  async reloadPersonas(): Promise<void> {
    this.personas = await personaRepo.list();
    await this.reloadAvatarVariants();
  }

  /** Connexion, modèle et paramètres pour traduire une fiche. */
  private async translationInput(persona: Persona): Promise<TranslationInput> {
    const target = this.target;
    if (!target) throw new Error(t().app.noConnection);
    const modelId = this.activeModelId;
    if (!modelId) throw new Error(t().app.noModel);
    const profile = await profileRepo.get(modelId);
    return {
      connection: target,
      modelId,
      persona,
      extraParameters: profile.customParameters,
      pack: this.pack,
    };
  }

  /**
   * Traduit la fiche d'un personnage (sans ses connaissances) dans la langue
   * des conversations, sans l'enregistrer : l'interface l'applique et garde de
   * quoi revenir en arrière. Lève une erreur lisible si rien n'est utilisable.
   */
  async translatePersona(persona: Persona): Promise<TranslatedSheet> {
    const sheet = await translateSheet(await this.translationInput(persona));
    if (!sheet) throw new Error(t().personas.translationFailed);
    return sheet;
  }

  /** Traduit les connaissances d'un personnage, sans les enregistrer. */
  async translatePersonaLore(
    persona: Persona,
    onProgress?: (done: number, total: number) => void,
  ): Promise<LoreTranslation> {
    return translateLorebook(await this.translationInput(persona), onProgress);
  }

  /** Après suppression d'une persona : recharger conversations et scènes. */
  async reloadConversations(): Promise<void> {
    this.conversations = await conversationRepo.list();
    await this.reloadParticipantIndex();
    const current = this.currentConversationId;
    if (current && this.conversations.some((c) => c.id === current)) {
      await this.openConversation(current);
    } else {
      this.closeConversation();
    }
  }
}

export const app = new AppState();
