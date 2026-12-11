import type { UiStrings } from "./en";

/**
 * Chaînes de l'interface, en français. Typé contre le pack anglais : une clé
 * oubliée ou en trop ne compile pas.
 */
export const frUi: UiStrings = {
  common: {
    cancel: "Annuler",
    close: "Fermer",
    save: "Enregistrer",
    delete: "Supprimer",
    add: "Ajouter",
    edit: "Modifier",
    duplicate: "Dupliquer",
    confirm: "Confirmer",
    back: "Retour",
    next: "Suivant",
    retry: "Réessayer",
    copy: "Copier",
    copied: "Copié",
    loading: "Chargement…",
    none: "Aucun",
    optional: "facultatif",
    unnamed: "Sans titre",
  },

  gender: {
    feminine: "Féminin",
    masculine: "Masculin",
    neutral: "Non précisé",
  },

  responseLength: {
    short: { label: "Brèves", reply: "brève", description: "1 ou 2 phrases parlées" },
    normal: { label: "Normales", reply: "normale", description: "1 à 3 phrases, plus si on le demande" },
    long: { label: "Longues", reply: "longue", description: "Peut raconter longuement si on le demande" },
  },

  sidebar: {
    tagline: "Un théâtre de poche",
    conversations: "Conversations",
    newConversation: "Nouvelle conversation",
    deleteConversation: "Supprimer la conversation",
    noConversations: "Aucune conversation.",
    createOneToStart: "Créez-en une pour commencer.",
    characters: "Personnages",
    settings: "Réglages",
    deleteConversationTitle: "Supprimer la conversation ?",
    deleteConversationBody: (title: string) =>
      `« ${title} » et tous ses messages seront définitivement supprimés.`,
  },

  curtain: {
    title: "Le rideau est baissé",
    withCast:
      "Votre troupe attend en coulisses. Reprenez une scène à gauche, ou lancez-en une toute neuve.",
    withoutCast:
      "La scène est vide. Inventez un premier personnage — un nom, une manie, un caractère — et le spectacle peut commencer.",
    createCharacter: "Créer un personnage",
    raiseCurtain: "Lever le rideau",
    available: (count: number) =>
      `${count} scène${count > 1 ? "s" : ""} en attente dans la colonne de gauche.`,
  },

  avatar: {
    fallbackName: "la persona",
    altText: (name: string) => `Avatar de ${name}`,
    moodTitle: (name: string, mood: string, percent: number | null) =>
      `${name} — humeur : ${mood}${percent === null ? "" : ` (${percent} %)`}`,
  },

  onboarding: {
    welcome: "Bienvenue",
    intro:
      "Cette application discute avec un modèle exécuté localement derrière une " +
      "API compatible OpenAI. Rien ne quitte votre machine.",
    serverAddress: "Adresse du serveur local",
    connectionHint:
      "Démarrez votre serveur d'inférence local, vérifiez son adresse et son port, puis réessayez.",
    noModelLoaded:
      "Le serveur répond mais aucun modèle n'est chargé. Chargez-en un dans votre serveur d'inférence puis réessayez.",
    testConnection: "Tester la connexion",
    connecting: "Connexion…",
    createFirstCharacter:
      "Créez votre premier personnage. Vous pourrez tout modifier ensuite.",
    whatShouldWeCallYou: "Comment doit-on vous appeler ?",
    namePlaceholder: "Votre prénom",
    userNameHint:
      "Ce nom désigne vos messages, en particulier dans les conversations réunissant plusieurs personnages.",
    continue: "Continuer",
    skipConnection: "Configurer la connexion plus tard",
    skipConnectionHint:
      "Pour passer par une passerelle distante comme OpenRouter, créez votre personnage maintenant, puis ajoutez la connexion dans les Réglages.",
  },

  cast: {
    title: "Scène",
    subtitle: "Décor et personnages",
    closePanel: "Fermer le panneau",
    afterCurrentTurn: "Après le tour en cours",
    theCharacter: "Le personnage",
    pendingEnter: (name: string) => `${name} entrera.`,
    pendingLeave: (name: string) => `${name} sortira.`,
    setting: "Décor",
    noSetting: "Aucune mise en scène.",
    editSetting: "Modifier le décor",
    settingHint:
      "Ajouté au prompt de chaque personnage présent. Les modèles ne relisent " +
      "pas le passé : le changement vaut pour les répliques à venir.",
    autonomousConversation: "Conversation autonome",
    afterYourMessage: "Après votre message",
    theyWait: "Ils attendent",
    roundsAmongThem: (n: number) => `${n} tour${n > 1 ? "s" : ""} entre eux`,
    continueNow: "Continuer maintenant",
    resumeAutonomy: "Reprendre l’autonomie",
    pauseAutonomy: "Mettre en pause",
    idleHint: "La reprise après un silence se règle dans Réglages → Conversation.",
    present: "Présents",
    available: "Disponibles",
    speakEarlier: "Parler plus tôt",
    speakLater: "Parler plus tard",
    makeLeave: (name: string) => `Faire sortir ${name}`,
    mustKeepOne: "Il doit rester un personnage dans la conversation",
    leave: "Sortir",
    makeEnter: (name: string) => `Faire entrer ${name}`,
    enter: "Entrer",
    allPresent: "Tous vos personnages sont présents.",
    objectives: "Objectifs secrets",
    objectivesHidden:
      "Chacun veut quelque chose et ne le dira pas. Devinez, ou jetez un œil.",
    objectivesNone: "Pas encore d'objectifs : ils seront écrits avant la prochaine réplique.",
    objectivesOff: "Les objectifs secrets sont désactivés dans les Réglages.",
    reveal: "Jeter un œil",
    hide: "Masquer",
    redistribute: "Redistribuer",
    goalLabel: "Veut",
    secretLabel: "Cache",
    noGoal: "Aucun objectif",
    editedByYou: "modifié par vous",
    goalPlaceholder: "obtenir de Marc qu'il avoue avoir vendu la maison",
    secretPlaceholder: "Facultatif",
    goalHint: "Laissez l'objectif vide pour que ce personnage n'en ait aucun.",
    describeArrival: "Décrivez son arrivée",
    describeDeparture: "Décrivez son départ",
    narrationHint:
      "Cette didascalie apparaît dans la conversation sans être attribuée à " +
      "quelqu'un ; les personnages présents la lisent comme un fait.",
    makeOthersReact: "Faire réagir les personnages présents",
    bringIn: "Faire entrer",
    sendOut: "Faire sortir",
  },

  personas: {
    title: "Personnages",
    subtitle: "Sélectionnez un personnage à gauche pour modifier sa fiche.",
    import: "Importer",
    export: "Exporter",
    addCharacter: "+ Personnage",
    newCharacter: "Nouveau personnage",
    defaultCharacterPrompt:
      "Tu es une présence posée et attentive. Tu réponds en français, avec " +
      "chaleur et concision. Tu tutoies ton interlocuteur.",
    exported: (count: number) =>
      `${count} personnage${count > 1 ? "s exportés" : " exporté"}.`,
    imported: (count: number) =>
      `${count} personnage${count > 1 ? "s ajoutés" : " ajouté"}.`,
    nothingImportable: "Aucun personnage exploitable dans ce fichier.",
    exportFileName: "distribution.json",
    importTitle:
      "Ajouter des personnages depuis une distribution Praxis ou des cartes de personnage SillyTavern (PNG ou JSON)",
    importFilter: "Personnages",
    unreadableFile: (file: string) =>
      `${file} : ni une distribution Praxis, ni une carte de personnage.`,
    exportCard: "Exporter la carte",
    exportCardTitle:
      "Enregistrer en carte de personnage SillyTavern : un PNG avec le portrait, ou du JSON",
    cardExported: (name: string) => `Carte de personnage de ${name} enregistrée.`,
    languageNames: { en: "anglais", fr: "français" },
    sheetInOtherLanguage: (sheet: string, conversation: string) =>
      `Cette fiche est rédigée en ${sheet} et les conversations se jouent en ` +
      `${conversation}. Le personnage parlera quand même ${conversation}.`,
    translateSheet: (language: string) => `Traduire en ${language}`,
    translating: "Traduction…",
    translated: "Fiche traduite. Relisez-la : tout reste modifiable.",
    translatingLore: (done: number, total: number) =>
      `Traduction des connaissances… ${done} sur ${total}.`,
    restoreOriginal: "Rétablir l’original",
    translationFailed:
      "Le modèle n’a rien renvoyé d’exploitable. La fiche n’a pas changé.",
    untranslatedEntries: (count: number) =>
      count > 1
        ? `${count} connaissances n’ont pas pu être traduites et restent dans leur langue d’origine.`
        : "Une connaissance n’a pas pu être traduite et reste dans sa langue d’origine.",
    lore: {
      button: (count: number) => (count > 0 ? `Connaissances (${count})` : "Connaissances"),
      buttonTitle: "Ce que le personnage sait de son monde (lorebook SillyTavern)",
      title: "Connaissances",
      hint:
        "Ce que le personnage sait de son monde. Une entrée lui revient quand " +
        "l’un de ses mots-clés apparaît dans les dernières répliques ; « Toujours » " +
        "la garde en tête en permanence. Les autres personnages n’en savent rien.",
      add: "+ Entrée",
      empty:
        "Aucune connaissance pour l’instant. Les cartes SillyTavern importées apportent leur lorebook.",
      filter: "Filtrer les entrées",
      commentPlaceholder: "Titre, pour vous y retrouver",
      keysPlaceholder: "Mots-clés, séparés par des virgules",
      keysUnused: "Toujours présente : les mots-clés ne servent pas.",
      contentPlaceholder: "Ce que le personnage sait, en quelques phrases",
      constant: "Toujours",
      enabled: "Active",
      condition: "Condition",
      secondaryPlaceholder: "Mots-clés secondaires",
      logic: {
        andAny: "et l’un de",
        andAll: "et tous",
        notAny: "mais aucun de",
        notAll: "mais pas tous",
      },
      scanDepth: "Répliques relues",
      scanDepthTitle: "Combien de dernières répliques sont lues pour chercher les mots-clés",
      tokenBudget: "Budget (jetons)",
      tokenBudgetTitle: "Place maximale des connaissances dans le prompt",
      unsupported:
        "Réglages SillyTavern conservés pour l’export mais sans effet ici (regex, probabilité…).",
      deleteEntry: "Supprimer l’entrée",
    },
    pickStartingPoint: "Choisir un point de départ",
    everythingEditable: "Tout reste modifiable après la création.",
    blankSheet: "Fiche vierge",
    createFreely: "Créer librement",
    portraitOf: (name: string) => `Portrait de ${name}`,
    templateRoles: {
      police: "Policier",
      robot: "Robot",
      scientist: "Scientifique",
      artist: "Artiste",
    },
    yourName: "Votre nom",
    yourNameHint: "Utilisé par les personnages pour s’adresser à vous.",
    characterList: "Liste des personnages",
    noDescription: "Sans description",
    namePlaceholder: "Nom",
    descriptionPlaceholder: "Description — qui est-il, en une ligne",
    genderTitle:
      "Accord des adjectifs et participes, pour ce personnage et pour ceux qui parlent de lui",
    showAllPortraits: "Afficher tous les portraits",
    choosePortrait: "Choisir un portrait",
    responseStyleTitle: "Style, réflexion et longueur des réponses",
    closeSettings: "Fermer les réglages",
    responseStyle: "Style de réponse",
    portraitCount: (count: number, gender: string) =>
      `${count} proposition${count > 1 ? "s" : ""} pour « ${gender} »`,
    choosePortraitNumber: (n: number) => `Choisir le portrait ${n}`,
    characterPlaceholder:
      "Caractère — comment il parle, ce qui le motive, ce qu'il évite",
    responseTone: "Ton des réponses",
    styles: {
      plain: { label: "Sobre", description: "Stable et factuel" },
      natural: { label: "Naturel", description: "Équilibré et vivant" },
      creative: { label: "Créatif", description: "Plus libre et surprenant" },
    },
    responseLengthTitle: "Longueur des réponses",
    lengthExplanation:
      "Praxis réserve automatiquement la place nécessaire dans la capacité du modèle.",
    stableTraits: "Traits marquants",
    stableTraitsHint:
      "Quelques mots facultatifs pour stabiliser sa personnalité.",
    traitsPlaceholder: "Ex. curieux, direct, protecteur",
    speechExamples: "Sa façon de parler",
    speechExamplesHint:
      "Quelques répliques typiques, en petits échanges séparés par une ligne vide. " +
      "C’est ce qui donne au personnage une voix à lui.",
    speechExamplesPlaceholder: (name: string, userName: string) =>
      `${userName} : On y va ?\n${name} : Deux minutes. Je finis mon café.\n\n` +
      `${name} : Non mais attends, t’as vraiment cru que j’allais dire oui ?`,
    noCharacters: "Aucun personnage. Créez-en un pour commencer une conversation.",
    deleteTitle: (name: string) => `Supprimer ${name} ?`,
    deleteSolo: (count: number) =>
      `${count} conversation${count > 1 ? "s" : ""} où il est seul en scène ` +
      `ser${count > 1 ? "ont" : "a"} supprimé${count > 1 ? "s" : ""}.`,
    deleteShared: (count: number) =>
      `${count} conversation${count > 1 ? "s" : ""} à plusieurs ` +
      `ser${count > 1 ? "ont" : "a"} conservé${count > 1 ? "s" : ""} : il quitte ` +
      `la scène, ses répliques restent lisibles.`,
    deleteEmotion: "Son état émotionnel sera supprimé.",
  },

  chat: {
    conversation: "Conversation",
    noCharacter: "Aucun personnage",
    serverFallback: "Serveur",
    connectedTo: (name: string, url: string) => `${name} connecté (${url})`,
    unreachable: (name: string) => `${name} inaccessible`,
    sceneButtonTitle: "Décor, personnages et automatisations",
    scene: "Scène",
    moreOptions: "Plus d’options",
    noModel: "aucun modèle",
    connection: "Connexion",
    sceneMemory: "Mémoire de la scène",
    temperature: "Température",
    temperatureAria: "Température de cette conversation",
    characterValue: "Valeur du personnage",
    modelCapacity: "Capacité du modèle",
    tokens: (formatted: string) => `${formatted} tokens`,
    contextSent: "Contexte envoyé",
    roomForReply: (length: string) => `Place pour une réponse ${length}`,
    upTo: (formatted: string) => `jusqu’à ${formatted}`,
    capacityBarTitle: "Contexte envoyé puis place réservée pour la réponse",
    capacityBarAria: "Répartition de la capacité du modèle",
    capacityNote:
      "Le reste est la marge disponible. Les anciens messages sont versés en mémoire avant de la dépasser.",
    openSettings: "Ouvrir les réglages",
    closeMemory: "Fermer la mémoire",
    memoryKicker: "Ce que les personnages n'oublient pas",
    memoryExplanation:
      "Chaque fait est retenu séparément et n'est retiré que si la scène le " +
      "contredit. Un personnage ne connaît que les faits établis devant lui. " +
      "Épinglez ce qui ne doit jamais être oublié : c'est rappelé avant chaque " +
      "réplique. Les anciens passages en rapport avec la scène sont aussi " +
      "retrouvés et rappelés mot pour mot.",
    memoryEmpty: "Aucun fait retenu pour le moment",
    memoryEmptyBody:
      "Les échanges récents sont encore transmis intégralement. Le registre se " +
      "remplit quand la conversation s'allonge — vous pouvez déjà y ajouter vos " +
      "propres faits.",
    memoryState: "Où en est la scène",
    memoryThreads: "Questions ouvertes",
    memoryAddPlaceholder: "Un fait à ne jamais oublier…",
    memoryAdd: "Ajouter",
    memoryPin: "Épingler",
    memoryUnpin: "Désépingler",
    memoryPinned: "Épinglé",
    memoryEdited: "Corrigé à la main",
    memoryDelete: "Retirer ce fait",
    memoryEdit: "Corriger",
    memoryCounts: (facts: number, covered: number, backlog: number) =>
      `${facts} ${facts > 1 ? "faits" : "fait"} · ${covered} messages lus` +
      (backlog > 0 ? ` · ${backlog} en attente` : ""),
    memoryAvailableAfter: (threshold: number) =>
      `Le registre automatique démarre après ${threshold} messages`,
    memoryCatchUp: "Mettre à jour",
    memoryRebuild: "Tout reconstruire",
    memoryRebuildTitle:
      "Relit toute la conversation depuis le début. Vos faits saisis, corrigés " +
      "ou épinglés sont conservés.",
    generating: "Lecture…",
    compressing: "Mise à jour de la mémoire…",
    compressingCount: (count: number) =>
      `${count} anciens messages à lire`,
    startingSituation: "Situation de départ",
    welcomeGroup: (names: string, first: string) =>
      `${names} sont là. Sous la zone de saisie, choisissez qui répond — ou ` +
      `laissez « Auto » et écrivez « @${first} » dans votre message.`,
    welcomeSolo: (name: string) => `Commencez une conversation avec ${name}.`,
    welcomeEmpty: "Créez d'abord un personnage dans la page Personnages.",
    everyone: "tout le monde",
    interrupted: "Réponse interrompue",
    showWholeLine: "Tout afficher ⏭",
    showWholeLineHint: "Afficher tout de suite la fin de la réplique",
    regenerate: "Régénérer",
    idleCountdown: (seconds: number) =>
      `Sans réponse de votre part, la conversation reprend dans ${seconds} s.`,
    pause: "Mettre en pause",
    waitForMyMessage: "Attendre mon message",
    scenePaused: "Scène en pause : les personnages n'enchaînent plus tout seuls.",
    resume: "Reprendre",
    whoSpeaks: "Qui prend la parole…",
    writingObjectives: "L'auteur distribue les objectifs secrets…",
    isAnswering: (name: string) => `${name} répond…`,
    thenSpeakers: (names: string) => `ensuite : ${names}`,
    sceneContinuesBelow: "La scène continue plus bas",
    newLinesBelow: "Nouvelles répliques plus bas",
    queued: "En attente",
    yourTurn: "À vous de parler",
    staySilent: "Se taire",
    staySilentHint: "Laisser les personnages parler entre eux jusqu'à votre intervention",
    reclaimFloor: "Reprendre la parole",
    reclaimFloorHint: "Laisser finir la réplique en cours, puis attendre votre message",
    listening: "Vous écoutez",
    listeningHint: "Les personnages poursuivent entre eux",
    composerOptions: "Options de saisie",
    composerOptionsTitle: "Parole, action ou événement de scène",
    speak: "Parler",
    speakHint: "Un message de votre part",
    sceneEvent: "Événement de scène",
    sceneEventHint: "Un bruit, une arrivée, un incident…",
    insertAction: "Insérer une action",
    insertActionHint: "Ajoute des *astérisques*",
    insertAside: "Glisser un aparté",
    insertAsideHint: "Dit au public : aucun personnage ne l'entend",
    asidePrefix: "aparté : ",
    aside: "aparté",
    asideHint: "Dit au public : personne en scène ne l'entend",
    to: "À",
    whoShouldAnswer: "Qui doit répondre",
    auto: "Auto",
    scenePlaceholder: "La sonnette de l'appartement retentit…",
    groupPlaceholder: "Écrire à la scène… @Nom pour appeler quelqu'un",
    writeTo: (name: string) => `Écrire à ${name}…`,
    createCharacterFirst: "Créez d'abord un personnage…",
    mentionListAria: "Personnages à mentionner",
    mentionTitle: "Appeler un personnage",
    willBeCalled: "Sera appelé dans ce message",
    noMatchingCharacter: "Aucun personnage correspondant",
    keyChoose: "choisir",
    keyInsert: "insérer",
    keyClose: "fermer",
    stop: "Arrêter",
    send: "Envoyer",
    makeArrive: "Faire arriver",
    sendLater: (base: string) => `${base} ensuite`,
    deferredTitle: "On vous répond : votre message part dès la fin du tour",
    interruptTitle:
      "Les personnages échangent entre eux : votre message coupe court aux tours restants",
    sceneNote: "Événement de scène — ce texte n’est attribué à personne.",
    willAnswer: (names: string, plural: boolean) =>
      `${names} ${plural ? "répondront" : "répondra"}.`,
    turnSpeaking: (name: string) => `${name} vous répond…`,
    turnChaining: (name: string) => `${name} enchaîne…`,
    turnDirecting: "La scène choisit qui prend la parole…",
    turnCompressing: "Compression du contexte…",
    turnWrappingAuto: "Les personnages enchaînent…",
    turnWrapping: "Fin du tour…",
    theCharacter: "Le personnage",
    floorHintAutonomous: "écrivez : vous reprenez la parole après cette réplique",
    floorHintDeferred: "vous pouvez écrire : votre message partira à la fin du tour",
  },

  curtainCall: {
    button: "Rideau",
    buttonTitle: "Baisser le rideau : la critique et les Molières de la soirée",
    kicker: "Le lendemain matin",
    title: "Revue de presse",
    close: "Relever le rideau",
    defaultPaper: "La Gazette des coulisses",
    starsAria: (n: number) => `${n} étoile${n > 1 ? "s" : ""} sur 5`,
    reviewLoading: "Le critique griffonne dans son carnet…",
    reviewFailed: "Le critique s'est éclipsé avant la fin.",
    retry: "Redemander une critique",
    rewrite: "Une autre critique",
    tooEarly: (min: number) =>
      `Trop tôt pour une critique : jouez au moins ${min} répliques, le critique ` +
      `n'est pas resté pour si peu.`,
    awardsTitle: "Les Molières de la soirée",
    noAwards: "Pas encore de lauréat : la soirée ne fait que commencer.",
    director: "Le metteur en scène",
    goalsTitle: "Les masques tombent",
    wanted: "Voulait",
    hid: "Cachait",
    secretOut: "💥 éventé",
    secretKept: "🤐 gardé",
    judging: "L'arbitre délibère…",
    judgeFailed: "L'arbitre n'a pas su trancher.",
    judgeRetry: "Rejuger",
    outcomes: { won: "Obtenu", partial: "À moitié", lost: "Raté" },
    stats: (lines: number, narrations: number, twists: number, asides: number) =>
      [
        `${lines} réplique${lines > 1 ? "s" : ""}`,
        narrations ? `${narrations} didascalie${narrations > 1 ? "s" : ""}` : "",
        twists ? `${twists} imprévu${twists > 1 ? "s" : ""}` : "",
        asides ? `${asides} aparté${asides > 1 ? "s" : ""}` : "",
      ].filter(Boolean).join(" · "),
    awards: {
      chatterbox: { icon: "🗣️", title: "Prix du moulin à paroles", detail: (n: number) => `${n} mots au compteur` },
      volcano: { icon: "🌋", title: "Prix du volcan", detail: (n: number) => `colère à ${n} %` },
      drama: { icon: "🎭", title: "Prix du mélodrame", detail: (n: number) => `émotion à ${n} %` },
      sunshine: { icon: "☀️", title: "Prix du rayon de soleil", detail: (n: number) => `joie à ${n} %` },
      diplomat: { icon: "🕊️", title: "Prix de la diplomatie", detail: (n: number) => `${n} accords donnés` },
      contrarian: { icon: "✋", title: "Prix de l'esprit de contradiction", detail: (n: number) => `${n} objections` },
      yesBut: {
        icon: "🤏",
        title: "Prix du « oui, mais… »",
        detail: (n: number) => `${n} accord${n > 1 ? "s" : ""} sous condition`,
      },
      curious: { icon: "🔍", title: "Prix de la curiosité", detail: (n: number) => `${n} répliques qui posent question` },
      whisperer: {
        icon: "🤫",
        title: "Prix de l'aparté",
        detail: (n: number) => `${n} confidence${n > 1 ? "s" : ""} au public`,
      },
      wallflower: {
        icon: "🪴",
        title: "Prix de la plante verte",
        detail: (n: number) => (n === 0 ? "pas un mot de la soirée" : `${n} réplique${n > 1 ? "s" : ""} en tout et pour tout`),
      },
      twist: { icon: "✦", title: "Prix du coup de théâtre", detail: (_n: number) => "décerné à l'imprévu" },
      strategist: {
        icon: "🎯",
        title: "Prix du stratège",
        detail: (n: number) => (n > 1 ? `${n} objectifs secrets atteints` : "objectif secret atteint"),
      },
    },
  },

  effects: {
    unanimous: (text: string) => `🎉 Accord unanime : « ${text} »`,
    ovation: "🌹 Triomphe ! Le public est debout",
    tomatoes: "🍅 Le public jette des tomates",
  },

  twist: {
    button: "Imprévu",
    title: "Faire arriver quelque chose dans la scène",
    menuTitle: "Quel genre d'imprévu ?",
    themes: {
      surprise: { icon: "🎲", label: "Surprise", hint: "Au hasard du metteur en scène" },
      catastrophe: { icon: "🔥", label: "Catastrophe", hint: "Ça casse, ça déborde, ça panique" },
      romance: { icon: "💌", label: "Romance", hint: "Un billet doux, un regard troublé" },
      absurd: { icon: "🦙", label: "Absurde", hint: "L'improbable, avec le plus grand sérieux" },
      mystery: { icon: "🕵️", label: "Mystère", hint: "Un indice que personne n'explique" },
      revelation: { icon: "💥", label: "Coup de théâtre", hint: "Un secret éclate" },
    },
  },

  coordination: {
    title: "Propositions et accords",
    hint: "Une absence de réponse ne vaut pas accord. Les conditions restent à résoudre.",
    intentHint: "Intention exprimée dans ce message",
    unknownPerson: "Ancien participant",
    pending: "Sans position exprimée",
    status: { open: "En discussion", agreed: "Accord obtenu", withdrawn: "Retirée", superseded: "Remplacée" },
    stance: { agree: "D’accord", disagree: "S’oppose", conditional: "Sous conditions" },
    intent: {
      statement: "Déclaration", question: "Question", answer: "Réponse", clarification: "Précision",
      proposal: "Proposition", agreement: "Accord", objection: "Objection", conditional: "Condition", withdrawal: "Retrait",
    },
  },

  newChat: {
    subtitle: "Choisissez les personnages. Vous pourrez modifier la scène à tout moment.",
    whoToTalkTo: "Avec qui voulez-vous discuter ?",
    castingHint: "Cliquez pour distribuer les rôles — l'ordre de sélection fixe l'ordre de parole.",
    noCharacters: "Aucun personnage.",
    createOneFirst: "Créez-en un d'abord.",
    situation: "Situation",
    optional: "facultative",
    situationPlaceholder:
      "Où êtes-vous, à quel moment, que vient-il de se passer ?",
    examples: [
      "Un soir d'automne, dans le salon d'un vieil appartement. " +
        "La pluie bat les fenêtres. Du thé refroidit sur la table et un livre " +
        "reste ouvert sur le canapé, manifestement abandonné en pleine lecture. " +
        "Personne n'a encore abordé le sujet qui fâche.",
      "Un train de nuit s'est arrêté entre deux gares. Les lumières " +
        "clignotent. Personne n'a franchi la porte du bout du wagon depuis " +
        "vingt minutes.",
      "Un concours de cuisine en direct. Il reste dix minutes au chrono, le " +
        "four vient de rendre l'âme et le jury approche déjà.",
      "Un ascenseur bloqué entre le 14e et le 15e étage d'une tour de " +
        "bureaux, à 23 h. Quelqu'un vient d'avouer qu'il est claustrophobe.",
      "Le dernier soir des vacances d'été, sur une plage. Le feu de camp " +
        "s'éteint et quelqu'un a trouvé une lettre jamais ouverte dans le sable.",
      "Le réfectoire d'un vaisseau spatial, six mois après le départ. La " +
        "machine à café vient de lâcher et le moral est au plus bas.",
    ],
    surpriseMe: "Surprenez-moi",
    hideOptions: "Masquer",
    showOptions: "Afficher",
    advancedOptions: "les options avancées",
    customTitle: "Titre personnalisé",
    titlePlaceholder: "Généré automatiquement si vide",
    speakingOrder: "Ordre de parole",
    pickAtLeastOne: "Choisissez au moins un personnage.",
    creating: "Création…",
    start: "Lever de rideau !",
  },

  fatal: {
    dbUnavailable: "La base de données est inaccessible",
    dbUnavailableBody: (detail: string) =>
      `L'application n'a pas pu ouvrir son stockage local. Vos données n'ont pas ` +
      `été modifiées. Détail : ${detail}`,
  },

  settings: {
    subtitle: "Tout reste sur votre machine — en coulisses, sous clé.",
    title: "Réglages",
    sectionsAria: "Rubriques des réglages",
    tabs: {
      connections: "Connexion",
      conversation: "Conversation",
      appearance: "Apparence",
      advanced: "Avancé",
      data: "Données",
    },
    language: "Langue",
    languageIntro:
      "L'interface et les personnages ne sont pas obligés de partager la même langue.",
    connections: "Connexions",
    connectionsHint:
      "Chaque connexion garde son adresse, sa clé, son modèle et son délai. " +
      "Basculer de l'une à l'autre ne demande aucune ressaisie.",
    remoteTag: "distant",
    serverTypeAria: "Type de serveur à ajouter",
    keepOneConnection: "Il doit rester au moins une connexion.",
    deleteConnectionTitle: "Supprimer cette connexion et sa clé",
    unnamed: "Sans nom",
    baseUrl: "URL de base",
    baseUrlHint:
      "L'adresse d'un serveur local, terminée par /v1. Les préréglages ci-dessus " +
      "remplissent celles des serveurs courants.",
    apiKey: "Clé API (facultative)",
    apiKeyHint:
      "Propre à cette connexion, stockée dans le coffre sécurisé du système — " +
      "jamais dans la base, ni dans les exports.",
    keySaved: "Clé enregistrée.",
    keyRemoved: "Clé supprimée du coffre.",
    timeout: "Délai d'expiration (secondes)",
    allowRemote:
      "Autoriser un hôte distant pour cette connexion (sinon, seul localhost est joignable)",
    remoteWarning:
      "Les conversations envoyées avec cette connexion quittent votre machine.",
    testing: "Test en cours…",
    testConnection: "Tester la connexion",
    connectionOk: "Connexion réussie.",
    modelForConnection: "Modèle utilisé par cette connexion",
    filterModels: "Filtrer la liste (ex. deepseek)",
    refresh: "Actualiser",
    automaticFirstModel: "— Automatique : le premier modèle exposé —",
    noModel: "aucun modèle",
    noModelsAnnounced:
      "Aucun modèle annoncé par ce serveur. Testez la connexion, ou chargez un " +
      "modèle côté serveur puis actualisez.",
    modelGone: (id: string) =>
      `Ce serveur ne liste plus ${id}. Les requêtes partiront quand même sous ce ` +
      `nom et échoueront probablement : choisissez-en un autre dans la liste.`,
    modelsAnnounced: (count: number) =>
      `${count} modèle${count > 1 ? "s" : ""} annoncé${count > 1 ? "s" : ""} par ` +
      `ce serveur. En « Automatique », le premier de la liste est employé — cela ` +
      `suffit à un serveur local qui n'en sert qu'un, mais pas à une passerelle ` +
      `qui en expose des centaines : choisissez explicitement.`,
    modelCapacity: "Capacité totale du modèle",
    automaticDetected: (k: number) => `Automatique (${k}K détectés)`,
    automaticFallback: (k: number) => `Automatique (${k}K de secours)`,
    custom: "Personnalisée…",
    capacityExplanation:
      "C'est tout ce que le modèle peut lire et écrire en une fois : identité, " +
      "conversation, situation et prochaine réponse. Praxis la demande au serveur ; " +
      "ne la saisissez que pour retenir un budget plus court. La longueur de " +
      "chaque réponse se choisit dans la fiche du personnage ; sa place est " +
      "réservée automatiquement.",
    capacityManual: (tokens: string) =>
      `Capacité saisie : ${tokens} tokens pour ce modèle.`,
    capacityDetected: (announced: string, used: string) =>
      `Détectée auprès du serveur : ${announced} tokens annoncés, ${used} ` +
      `employés en gardant une marge.`,
    capacityFallback: (tokens: string) =>
      `Ce serveur n'annonce pas sa capacité ; repli sur ${tokens} tokens.`,
    customCapacity: "Capacité personnalisée",
    capacitySaved: (k: number) => `Capacité enregistrée : ${k}K.`,
    capacityReturned: "Capacité rendue au serveur.",
    capacityTooSmall: "Indiquez une capacité d’au moins 2 048 tokens.",
    advancedInference: "Inférence avancée",
    hide: "Masquer",
    show: "Afficher",
    technicalParameters: "les paramètres techniques",
    fallbackCapacity: "Capacité de secours du mode Automatique",
    fallbackCapacityHint:
      "Utilisée uniquement lorsqu'aucune capacité précise n'est enregistrée pour " +
      "le modèle actif.",
    selectModelFirst: "Sélectionnez d'abord un modèle.",
    technicalProfileOf: (id: string) => `Profil technique de ${id}.`,
    reasoningOff: "Raisonnement désactivé",
    reasoningOffBody:
      "Praxis n'expose pas de mode réfléchi : le raisonnement est coupé à chaque " +
      "requête, quel que soit le serveur. Ces paramètres sont ajoutés " +
      "automatiquement et remplacent toute valeur contradictoire ci-dessous. Un " +
      "serveur qui ne les connaît pas les ignore.",
    otherCustomParameters: "Autres paramètres personnalisés (JSON, facultatif)",
    reasoningKeyManaged:
      "La clé « reasoning » est gérée par Praxis et retirée de ce champ.",
    saveProfile: "Enregistrer le profil",
    profileSaved: "Profil enregistré. Le raisonnement reste désactivé.",
    parametersMustBeObject: "les paramètres doivent être un objet JSON",
    performance: "Performance",
    historyWindow: "Messages conservés en clair avant résumé",
    historyWindowHint: (keptRecent: number, ratioPercent: number) =>
      `Chaque requête retraite les messages pas encore versés en mémoire, et une ` +
      `scène à deux personnages produit trois messages par tour. Au-delà de ce ` +
      `nombre, les plus anciens sont lus et leurs faits rejoignent le registre ; ` +
      `les passages anciens restent retrouvables mot pour mot. Baissez-le si les ` +
      `réponses ralentissent. Le défaut est 30. Les ${keptRecent} messages les ` +
      `plus récents restent toujours transmis mot pour mot ; une mise à jour est ` +
      `aussi déclenchée vers ${ratioPercent} % de la fenêtre.`,
    groupConversation: "Conversation à plusieurs personnages",
    whoSpeaks: "Qui prend la parole",
    roundRobin: "Ordre de la scène",
    modelDecides: "Le modèle décide",
    whoSpeaksHint:
      "« Ordre de la scène » suit la distribution en donnant priorité aux questions directes. " +
      "« Le modèle décide » choisit le prochain locuteur après chaque réplique ; un personnage " +
      "peut répondre à nouveau ou se taire. Vos mentions « @Nom » restent prioritaires. " +
      "Les conversations de groupe suivent aussi les intentions et les accords. Ces analyses " +
      "courtes utilisent la connexion choisie et peuvent ajouter une pause entre les répliques.",
    autoRounds: "Échanges automatiques entre personnages",
    autoRoundsNone: "Aucun — ils attendent votre message",
    autoRoundsN: (n: number) => `${n} tour${n > 1 ? "s" : ""} supplémentaire${n > 1 ? "s" : ""}`,
    autoRoundsHint: (cap: number) =>
      `Après votre message, les personnages se répondent entre eux pendant ce ` +
      `nombre de tours. Un plafond dur de ${cap} prises de parole par personnage ` +
      `s'applique dans tous les cas, et « Arrêter » interrompt la série ` +
      `immédiatement.`,
    idleResume: "Reprise après un silence (secondes)",
    idleResumeHint:
      "Si vous ne dites rien pendant ce temps, les personnages reprennent la " +
      "parole entre eux. 0 pour qu'ils attendent toujours votre message. Taper " +
      "dans la zone de saisie repousse l'échéance.",
    sceneTwists: "Imprévus quand la scène tourne en rond",
    sceneEffects: "Effets de scène",
    sceneEffectsHint:
      "Confettis quand tout le monde tombe d'accord, la scène qui tremble quand " +
      "quelqu'un crie, des rires qui s'envolent, un coup de projecteur sur les " +
      "imprévus. Purement visuel ; coupé aussi quand le système demande moins " +
      "d'animations.",
    sceneTwistsHint: (lines: number) =>
      "Quand les personnages se répètent sans vous, le modèle écrit une " +
      "didascalie qui relance la scène : une nouvelle qui tombe, un incident, " +
      "un geste inattendu. Cela coûte une courte requête de plus, au plus une " +
      `fois toutes les ${lines} répliques.`,
    sceneObjectives: "Objectifs secrets",
    sceneObjectivesHint:
      "Au début d'une scène à plusieurs, ou quand quelqu'un entre, le modèle " +
      "donne à chacun un but qui contrarie celui d'un autre, parfois avec un " +
      "secret. Ils le poursuivent même quand vous vous taisez. Cela coûte une " +
      "requête de plus par distribution ; les objectifs se lisent et se " +
      "modifient dans le panneau de la distribution.",
    characterBehaviour: "Comportement des personnages",
    defaultPersona: "Personnage proposé au démarrage d'une conversation",
    noneOption: "— Aucun —",
    keepEmotion: "Conserver l'évolution émotionnelle des personnages",
    analyseReaction: "Analyser leur réaction avant chaque réponse",
    analyseReactionHint:
      "Rend les réactions plus expressives, au prix d'une courte requête " +
      "supplémentaire avant chaque réplique.",
    varyAvatars: "Faire varier les avatars selon l'humeur et le moment de la journée",
    reset: (name: string) => `Réinitialiser ${name}`,
    theme: "Thème",
    themeIntro:
      "Le changement est immédiat. « Système » suit automatiquement le mode clair " +
      "ou sombre de votre ordinateur.",
    themes: {
      system: { label: "Système", description: "Suit votre ordinateur" },
      dark: { label: "Sombre", description: "Velours et pénombre" },
      light: { label: "Clair", description: "Papier et lumière" },
    },
    readingComfort: "Confort de lecture",
    conversationTextSize: "Taille des conversations",
    conversationTextSizeHint: "Modifie les répliques et la zone de saisie.",
    textSizes: {
      small: { label: "Petite", description: "Plus de texte à l’écran" },
      normal: { label: "Normale", description: "Lecture équilibrée" },
      large: { label: "Grande", description: "Lecture plus confortable" },
    },
    revealSpeed: "Vitesse des répliques",
    revealSpeedHint:
      "Les répliques s’affichent au rythme de la lecture, et le personnage suivant attend que vous ayez lu.",
    revealSpeeds: {
      slow: { label: "Lente", description: "Le temps de tout savourer" },
      normal: { label: "Normale", description: "Un rythme de lecture posé" },
      fast: { label: "Rapide", description: "Pour lire en diagonale" },
      instant: { label: "Instantanée", description: "Aussi vite que le modèle écrit" },
    },
    threadSpacing: "Espacement du fil",
    threadSpacingHint:
      "Change l’air entre les messages sans modifier leur contenu.",
    densities: {
      comfortable: { label: "Confortable", description: "Bulles plus aérées" },
      compact: { label: "Compacte", description: "Plus de messages visibles" },
    },
    data: "Données",
    exportAll: "Exporter tout en JSON",
    importBackup: "Importer une sauvegarde",
    deleteAll: "Supprimer toutes les données",
    exportFileName: "praxis-export.json",
    exportDone: "Export terminé.",
    importDone: "Import terminé. Rechargement…",
    importFailed: (reason: string) => `Échec de l'import : ${reason}`,
    allowRemoteTitle: "Autoriser un serveur distant ?",
    allowRemotePreset: (name: string, url: string) =>
      `${name} (${url}) n'est pas sur votre machine.`,
    allowRemoteBody:
      "Les messages, personnages et souvenirs employés avec cette connexion " +
      "seront transmis à ce serveur, soumis à ses conditions et à sa politique " +
      "de conservation. Les connexions locales ne sont pas concernées.",
    allowThisConnection: "J'autorise cette connexion",
    deleteConnectionModal: (name: string) => `Supprimer « ${name} » ?`,
    deleteConnectionBody:
      "Cette connexion et sa clé API seront effacées. Vos conversations, " +
      "personnages et souvenirs ne sont pas touchés.",
    wipeTitle: "Tout supprimer ?",
    wipeBody:
      "Conversations, personnages, états émotionnels et réglages seront " +
      "définitivement effacés de cette machine. Cette action est irréversible.",
    wipeConfirm: "Supprimer définitivement",
    presetHints: {
      mlxserve: "Serveur local de MLX Core, sur son port par défaut.",
      llamacpp: "Serveur intégré de llama.cpp.",
      ollama: "API compatible OpenAI exposée par Ollama.",
      openrouter:
        "Passerelle distante : les conversations envoyées avec cette connexion " +
        "quittent votre machine. Une clé API est nécessaire.",
    },
    uiLanguage: "Langue de l'interface",
    conversationLanguage: "Langue des conversations",
    conversationLanguageHint:
      "La langue dans laquelle les personnages parlent. Elle est fixée par le " +
      "prompt, donc indépendante de la langue de l'interface.",
  },

  persona: {
    name: "Nom",
    description: "Description",
    personalityPrompt: "Personnalité (prompt système)",
  },

  app: {
    narrationSpeaker: "Scène",
    generatedTwist: "Imprévu écrit par le modèle pour relancer la scène",
    twistWillHappen: "L'imprévu arrivera dès la fin de la réplique en cours.",
    objectivesFailed: "Le modèle n'a pas rendu d'objectifs utilisables. Réessayez, ou écrivez-les vous-même.",
    twistFailed: "Le metteur en scène n'a rien trouvé cette fois. Relancez le dé !",
    personaWillEnter: (name: string) =>
      `${name} entrera dès la fin du tour en cours.`,
    personaWillLeave: (name: string) =>
      `${name} sortira dès la fin du tour en cours.`,
    autoTurnsExhausted:
      "Les personnages ont déjà enchaîné plusieurs tours. Écrivez un message pour relancer la scène.",
    noConnection: "Aucune connexion configurée. Ajoutez un serveur dans les réglages.",
    noModel: "Aucun modèle sélectionné. Choisissez un modèle dans les réglages.",
    waitBeforeRebuildingMemory:
      "Attendez la fin de la réponse avant de mettre à jour la mémoire.",
    cannotRebuildMemoryOffline:
      "Impossible de mettre à jour la mémoire sans modèle connecté.",
    memoryAppearsLater: (keptMessages: number) =>
      `La mémoire se remplira lorsque la conversation dépassera ` +
      `${keptMessages} messages ; les échanges actuels sont encore ` +
      `transmis intégralement.`,
    memoryRebuildFailed: (reason: string) =>
      `Impossible de mettre à jour la mémoire : ${reason}. Réessayez avec ce même bouton.`,
    nothingOldToMemorize: "Il n'y a pas encore d'anciens messages à verser en mémoire.",
    memoryRebuilt: (factCount: number) =>
      `Mémoire à jour à partir des messages d'origine : ${factCount} ` +
      `${factCount > 1 ? "faits" : "fait"} au registre.`,
    memoryUpdated: (absorbed: number, changed: number) =>
      `Mémoire mise à jour : ${absorbed} ancien` +
      `${absorbed > 1 ? "s messages lus" : " message lu"}` +
      (changed > 0 ? `, ${changed} ${changed > 1 ? "faits ajoutés ou corrigés" : "fait ajouté ou corrigé"}.` : `, rien de nouveau à retenir.`),
    autoMemoryInterrupted: (reason: string) =>
      `Mise à jour automatique de la mémoire interrompue : ${reason}. La ` +
      `conversation continue normalement. Ouvrez ••• → Mémoire de la scène pour ` +
      `réessayer tout de suite, ou attendez la prochaine tentative automatique.`,
  },
};
