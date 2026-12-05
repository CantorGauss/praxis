import type { ConnectionTarget, GoalOutcome, GoalVerdict, Message, Mood } from "../types";
import { DEFAULT_PROMPT_PACK, type PromptPack } from "../i18n/prompts";
import { chatCompletion, noThinkingRequestParameters } from "./llmClient";
import { countAsides, publicText, splitActions } from "./messageFormat";
import type { MessageLabeller, Participant } from "./scene";

/**
 * Baisser le rideau : la critique du lendemain, les Molières de la soirée, et
 * les objectifs secrets enfin dévoilés.
 *
 * Les Molières sont calculés ici, sans modèle, à partir de ce que la scène a
 * déjà enregistré — humeurs figées, intentions, accords, apartés. La critique
 * et le verdict sur les objectifs, eux, sont écrits par le modèle ; comme
 * partout ailleurs, sa réponse n'est jamais crue sur parole et un échec ne
 * casse rien.
 */

/** En dessous, la scène n'a pas encore assez joué pour être critiquée. */
export const MIN_LINES_FOR_REVIEW = 4;

/** Répliques récentes lues par le critique. */
const REVIEW_CONTEXT_MESSAGES = 40;
/** Au-delà, une réplique est tronquée dans ce que lit le critique. */
const REVIEW_LINE_CHARS = 400;
/** Une citation de palmarès reste une citation, pas un paragraphe. */
const QUOTE_CHARS = 110;

export type AwardId =
  | "chatterbox"
  | "volcano"
  | "drama"
  | "sunshine"
  | "diplomat"
  | "contrarian"
  | "yesBut"
  | "curious"
  | "whisperer"
  | "wallflower"
  | "twist"
  | "strategist";

export type SceneAward = {
  id: AwardId;
  /** Lauréats ex aequo ; vide pour le prix du coup de théâtre, qui revient à la scène. */
  winnerIds: string[];
  /** Le chiffre qui justifie le prix (mots, objections, apartés…). */
  count: number;
  /** Une réplique ou une didascalie à citer, quand le prix en mérite une. */
  quote: string | null;
};

export type SceneStats = {
  lines: number;
  narrations: number;
  twists: number;
  asides: number;
};

/** Seuil d'intensité à partir duquel une humeur mérite un prix. */
const AWARD_INTENSITY = 0.45;

const MOOD_AWARDS: { id: AwardId; moods: Mood[] }[] = [
  { id: "volcano", moods: ["angry", "annoyed", "disgusted"] },
  { id: "drama", moods: ["shocked", "sad", "afraid", "surprised"] },
  { id: "sunshine", moods: ["joyful"] },
];

/** Ce qui se cite d'une réplique : la parole d'abord, le geste à défaut. */
function quote(text: string): string {
  const heard = publicText(text) || text;
  const spoken = splitActions(heard)
    .filter((segment) => segment.kind === "speech")
    .map((segment) => segment.text)
    .join(" ");
  const clean =
    spoken.replace(/\s+/g, " ").trim() ||
    heard.replace(/\*/g, "").replace(/\s+/g, " ").trim();
  if (clean.length <= QUOTE_CHARS) return clean;
  const cut = clean.slice(0, QUOTE_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${(space > 40 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function words(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Les répliques des personnages, terminées et non vides. */
function characterLines(messages: Message[]): (Message & { personaId: string })[] {
  return messages.filter(
    (m): m is Message & { personaId: string } =>
      m.kind === "speech" &&
      m.role === "assistant" &&
      Boolean(m.personaId) &&
      m.status !== "error" &&
      m.content.trim().length > 0,
  );
}

export function sceneStats(messages: Message[]): SceneStats {
  const narrations = messages.filter((m) => m.kind === "narration");
  return {
    lines: messages.filter(
      (m) => m.kind === "speech" && m.status !== "error" && m.content.trim(),
    ).length,
    narrations: narrations.length,
    twists: narrations.filter((m) => m.role === "assistant").length,
    asides: messages.reduce((sum, m) => sum + countAsides(m.content), 0),
  };
}

/** Lauréats d'un décompte : tous ceux qui atteignent le maximum, s'il dépasse le seuil. */
function leaders(counts: Map<string, number>, minimum: number): { ids: string[]; count: number } | null {
  let best = 0;
  for (const value of counts.values()) best = Math.max(best, value);
  if (best < minimum) return null;
  return {
    ids: [...counts].filter(([, value]) => value === best).map(([id]) => id),
    count: best,
  };
}

/**
 * Palmarès de la scène. Seuls les personnages qui ont parlé concourent ; un
 * prix sans lauréat crédible n'est pas décerné plutôt que donné au hasard.
 *
 * `cast` : la distribution à considérer, dans l'ordre de la scène. Un
 * personnage sorti en cours de route concourt encore pour ce qu'il a dit.
 */
export function computeAwards(messages: Message[], cast: Participant[]): SceneAward[] {
  const lines = characterLines(messages).filter((m) => cast.some((p) => p.id === m.personaId));
  if (lines.length === 0) return [];
  const awards: SceneAward[] = [];
  const tally = () => new Map<string, number>(cast.map((p) => [p.id, 0]));
  const add = (map: Map<string, number>, id: string, n = 1) =>
    map.set(id, (map.get(id) ?? 0) + n);

  const wordCounts = tally();
  const lineCounts = tally();
  const questions = tally();
  const asides = tally();
  const agreements = tally();
  const objections = tally();
  const conditionals = tally();

  for (const m of lines) {
    const heard = publicText(m.content);
    add(wordCounts, m.personaId, words(heard));
    add(lineCounts, m.personaId);
    add(asides, m.personaId, countAsides(m.content));
    add(questions, m.personaId, (heard.match(/\?/g) ?? []).length > 0 ? 1 : 0);
    const interaction = m.interaction;
    if (!interaction) continue;
    if (interaction.intent === "objection") add(objections, m.personaId);
    for (const response of interaction.responses) {
      if (response.stance === "agree") add(agreements, m.personaId);
      else if (response.stance === "disagree") add(objections, m.personaId);
      else add(conditionals, m.personaId);
    }
    if (interaction.intent === "conditional" && interaction.responses.length === 0) {
      add(conditionals, m.personaId);
    }
  }

  // Le prix du bavardage n'a de sens que s'il y a de la concurrence.
  const speakers = [...lineCounts.values()].filter((n) => n > 0).length;
  if (speakers > 1) {
    const chatty = leaders(wordCounts, 1);
    if (chatty) awards.push({ id: "chatterbox", winnerIds: chatty.ids.slice(0, 1), count: chatty.count, quote: null });
  }

  // Prix d'humeur : la réplique la plus intense de la famille d'humeurs.
  for (const { id, moods } of MOOD_AWARDS) {
    let best: (typeof lines)[number] | null = null;
    for (const m of lines) {
      const r = m.reaction;
      if (!r || !moods.includes(r.mood) || r.intensity < AWARD_INTENSITY) continue;
      if (!best || r.intensity > (best.reaction?.intensity ?? 0)) best = m;
    }
    if (best) {
      awards.push({
        id,
        winnerIds: [best.personaId],
        count: Math.round((best.reaction?.intensity ?? 0) * 100),
        quote: quote(best.content),
      });
    }
  }

  const counted: [AwardId, Map<string, number>, number][] = [
    ["diplomat", agreements, 2],
    ["contrarian", objections, 2],
    ["yesBut", conditionals, 1],
    ["curious", questions, 3],
    ["whisperer", asides, 1],
  ];
  for (const [id, counts, minimum] of counted) {
    const won = leaders(counts, minimum);
    if (won) awards.push({ id, winnerIds: won.ids, count: won.count, quote: null });
  }

  // La plante verte : quelqu'un qui a bien moins parlé que les autres, dans
  // une scène assez peuplée pour qu'on le remarque.
  if (cast.length >= 3) {
    const counts = [...lineCounts];
    const most = Math.max(...counts.map(([, n]) => n));
    const least = Math.min(...counts.map(([, n]) => n));
    if (most >= 4 && least * 3 <= most) {
      const quietest = counts.filter(([, n]) => n === least).map(([id]) => id);
      if (quietest.length < cast.length) {
        awards.push({ id: "wallflower", winnerIds: quietest.slice(0, 1), count: least, quote: null });
      }
    }
  }

  // Le coup de théâtre : le dernier imprévu écrit par le metteur en scène.
  const twist = [...messages].reverse().find((m) => m.kind === "narration" && m.role === "assistant");
  if (twist) awards.push({ id: "twist", winnerIds: [], count: 0, quote: quote(twist.content) });

  return awards;
}

// ---------------------------------------------------------------------------
// La critique
// ---------------------------------------------------------------------------

export type SceneReview = {
  newspaper: string | null;
  headline: string | null;
  /** De 1 à 5 ; null quand le critique n'a pas noté. */
  stars: number | null;
  body: string;
};

function field(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/**
 * Lit la réponse du critique. On attend du JSON, mais un petit modèle écrit
 * volontiers sa critique en prose : on la garde alors telle quelle, sans
 * journal ni étoiles, plutôt que de la jeter.
 *
 * Exporté pour les tests.
 */
export function parseReview(raw: string): SceneReview | null {
  const text = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const data = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      const body = field(data.review ?? data.body ?? data.critique, 900);
      if (body) {
        const rawStars = Number(data.stars ?? data.rating ?? data.etoiles);
        return {
          newspaper: field(data.newspaper ?? data.journal, 60),
          headline: field(data.headline ?? data.title ?? data.titre, 140),
          stars: Number.isFinite(rawStars) ? Math.min(5, Math.max(1, Math.round(rawStars))) : null,
          body,
        };
      }
    } catch {
      // Pas du JSON valide : on retombe sur la prose.
    }
  }
  const prose = field(text.replace(/[{}"]/g, " "), 900);
  return prose && prose.length >= 40
    ? { newspaper: null, headline: null, stars: null, body: prose }
    : null;
}

/**
 * Les dernières répliques, telles que les lit le critique ou l'arbitre.
 * `text` choisit ce qu'on garde d'une réplique : tout, apartés compris, pour
 * le critique qui est dans la salle ; ce qui s'est dit en scène pour l'arbitre.
 */
function curtainTranscript(
  messages: Message[],
  label: MessageLabeller,
  pack: PromptPack,
  text: (m: Message) => string,
): string {
  return messages
    .filter((m) => m.status !== "error")
    .map((m) => ({ m, content: text(m).trim() }))
    .filter(({ content }) => content)
    .slice(-REVIEW_CONTEXT_MESSAGES)
    .map(({ m, content }) => {
      const clipped =
        content.length > REVIEW_LINE_CHARS ? `${content.slice(0, REVIEW_LINE_CHARS)}…` : content;
      return m.kind === "narration"
        ? pack.director.narrationLine(clipped)
        : pack.director.transcriptLine(label(m), clipped);
    })
    .join("\n");
}

export type ReviewInput = {
  connection: ConnectionTarget;
  modelId: string;
  /** Toute la distribution, présents et sortis, avec leur identité publique. */
  cast: { name: string; description: string | null }[];
  sceneDescription: string | null;
  summary: string | null;
  messages: Message[];
  label: MessageLabeller;
  userName: string;
  extraParameters?: Record<string, unknown>;
  pack?: PromptPack;
  /** Ce que chacun voulait en secret, déjà mis en forme. */
  objectives?: string | null;
};

/**
 * La critique du lendemain. Le critique est dans la salle : il entend les
 * apartés, et ne se prive pas de les commenter.
 */
export async function writeReview(input: ReviewInput): Promise<SceneReview | null> {
  const pack = input.pack ?? DEFAULT_PROMPT_PACK;
  const roster = input.cast
    .map((p) => (p.description ? `- ${p.name} : ${p.description}` : `- ${p.name}`))
    .join("\n");
  const transcript = curtainTranscript(input.messages, input.label, pack, (m) => m.content);

  try {
    const raw = await chatCompletion(
      { ...input.connection, timeoutMs: Math.max(input.connection.timeoutMs, 60_000) },
      {
        ...noThinkingRequestParameters(input.connection, input.extraParameters ?? {}),
        model: input.modelId,
        temperature: 0.9,
        max_tokens: 500,
        messages: [
          { role: "system", content: pack.review.system({ userName: input.userName }) },
          {
            role: "user",
            content: pack.review.user({
              situation: input.sceneDescription?.trim() || null,
              summary: input.summary?.trim() || null,
              roster,
              transcript,
              objectives: input.objectives ?? null,
            }),
          },
        ],
      },
    );
    return parseReview(raw);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Les objectifs dévoilés
// ---------------------------------------------------------------------------

/** Un objectif à juger : ce que le personnage voulait, et ce qu'il cachait. */
export type JudgedGoal = { personaId: string; name: string; goal: string; secret: string | null };

/** La raison d'un verdict reste une phrase. */
const VERDICT_REASON_CHARS = 180;

const VERDICT_NAME_KEYS = ["name", "nom", "character", "personnage"];
const VERDICT_OUTCOME_KEYS = ["outcome", "result", "verdict", "résultat", "resultat"];
const VERDICT_SECRET_KEYS = ["secret_out", "secretout", "secret_revealed", "secretrevealed", "secret"];
const VERDICT_REASON_KEYS = ["reason", "why", "raison", "explanation", "explication"];

/** Ce qu'un modèle écrit pour chaque issue, en anglais comme en français. */
const OUTCOME_WORDS: Record<GoalOutcome, string[]> = {
  won: ["won", "win", "success", "succeeded", "achieved", "réussi", "obtenu", "atteint", "gagné"],
  partial: ["partial", "partly", "half", "mixed", "partiel", "à moitié", "à moitié obtenu"],
  lost: ["lost", "lose", "failed", "fail", "failure", "raté", "échoué", "échec", "perdu"],
};

function valueOf(entry: Record<string, unknown>, keys: string[]): unknown {
  for (const key of Object.keys(entry)) {
    if (keys.includes(key.toLowerCase())) return entry[key];
  }
  return undefined;
}

function outcomeOf(value: unknown): GoalOutcome | null {
  if (typeof value !== "string") return null;
  const word = value.trim().toLowerCase();
  for (const outcome of Object.keys(OUTCOME_WORDS) as GoalOutcome[]) {
    if (OUTCOME_WORDS[outcome].includes(word)) return outcome;
  }
  return null;
}

function secretOutOf(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return null;
  const word = value.trim().toLowerCase();
  if (["true", "yes", "oui", "vrai"].includes(word)) return true;
  if (["false", "no", "non", "faux"].includes(word)) return false;
  return null;
}

/**
 * Verdicts lisibles d'une réponse libre, dans l'ordre des objectifs. Seuls les
 * personnages jugés sont retenus, une fois chacun, et seulement avec une issue
 * reconnue : un verdict deviné serait pire que pas de verdict. Un personnage
 * sans secret n'a pas de secret éventé, quoi qu'en dise le modèle.
 *
 * Exporté pour les tests.
 */
export function parseVerdicts(raw: string, goals: readonly JudgedGoal[]): GoalVerdict[] {
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start === -1 || end <= start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const found = new Map<string, GoalVerdict>();
  for (const entry of parsed) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const name = valueOf(record, VERDICT_NAME_KEYS);
    if (typeof name !== "string") continue;
    const goal = goals.find((g) => g.name.trim().toLowerCase() === name.trim().toLowerCase());
    const outcome = outcomeOf(valueOf(record, VERDICT_OUTCOME_KEYS));
    if (!goal || !outcome || found.has(goal.personaId)) continue;
    found.set(goal.personaId, {
      personaId: goal.personaId,
      outcome,
      reason: field(valueOf(record, VERDICT_REASON_KEYS), VERDICT_REASON_CHARS),
      secretOut: goal.secret ? secretOutOf(valueOf(record, VERDICT_SECRET_KEYS)) : null,
    });
  }
  return goals.flatMap((g) => found.get(g.personaId) ?? []);
}

/**
 * Le Molière du stratège : ceux qui ont obtenu exactement ce qu'ils voulaient.
 * Quand tout le monde gagne, personne ne gagne : pas de prix.
 */
export function strategistAward(verdicts: readonly GoalVerdict[]): SceneAward | null {
  const won = verdicts.filter((v) => v.outcome === "won");
  if (won.length === 0 || (verdicts.length > 1 && won.length === verdicts.length)) return null;
  return {
    id: "strategist",
    winnerIds: won.map((v) => v.personaId),
    count: won.length,
    quote: won.length === 1 ? won[0].reason : null,
  };
}

export type VerdictInput = {
  connection: ConnectionTarget;
  modelId: string;
  goals: JudgedGoal[];
  sceneDescription: string | null;
  summary: string | null;
  messages: Message[];
  label: MessageLabeller;
  userName: string;
  extraParameters?: Record<string, unknown>;
  pack?: PromptPack;
};

/**
 * Qui a obtenu ce qu'il voulait. L'arbitre ne juge que ce qui s'est dit en
 * scène : un aparté au public ne trahit aucun secret. Null quand le modèle n'a
 * rien rendu d'utilisable.
 */
export async function judgeObjectives(input: VerdictInput): Promise<GoalVerdict[] | null> {
  if (input.goals.length === 0) return [];
  const pack = input.pack ?? DEFAULT_PROMPT_PACK;
  const goals = input.goals
    .map((g) => pack.objectives.goalLine(g.name, g.goal, g.secret))
    .join("\n");
  const transcript = curtainTranscript(input.messages, input.label, pack, (m) =>
    publicText(m.content),
  );

  try {
    const raw = await chatCompletion(
      { ...input.connection, timeoutMs: Math.max(input.connection.timeoutMs, 60_000) },
      {
        ...noThinkingRequestParameters(input.connection, input.extraParameters ?? {}),
        model: input.modelId,
        temperature: 0.2,
        max_tokens: 90 * input.goals.length + 60,
        messages: [
          { role: "system", content: pack.verdicts.system({ userName: input.userName }) },
          {
            role: "user",
            content: pack.verdicts.user({
              situation: input.sceneDescription?.trim() || null,
              summary: input.summary?.trim() || null,
              goals,
              transcript,
              names: input.goals.map((g) => g.name),
            }),
          },
        ],
      },
    );
    const verdicts = parseVerdicts(raw, input.goals);
    return verdicts.length ? verdicts : null;
  } catch {
    return null;
  }
}
