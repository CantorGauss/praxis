/**
 * Découpe un message en segments « paroles » et « actions ».
 * Les actions suivent la convention d'écriture *entre astérisques*
 * (ex. *sourit doucement*). Un astérisque non refermé sur la même ligne
 * reste du texte normal — important pendant le streaming.
 */

export type MessageSegment = {
  kind: "speech" | "action";
  text: string;
};

const ACTION_PATTERN = /\*([^*\n]+?)\*/g;

export function splitActions(content: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let lastIndex = 0;
  for (const match of content.matchAll(ACTION_PATTERN)) {
    if (match.index > lastIndex) {
      segments.push({ kind: "speech", text: content.slice(lastIndex, match.index) });
    }
    segments.push({ kind: "action", text: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) {
    segments.push({ kind: "speech", text: content.slice(lastIndex) });
  }
  return segments;
}

/**
 * Apartés : une phrase dite au public, que personne en scène n'entend.
 *
 * Forme reconnue : « (aparté : …) », « [aside: …] », « (à part, au public — …) ».
 * Le séparateur est obligatoire : « (à part ça, tout va bien) » reste une
 * parenthèse ordinaire. Comme pour les actions, un aparté non refermé reste du
 * texte normal pendant le streaming.
 */
const ASIDE_PATTERN =
  /[(\[]\s*(?:en\s+)?(?:apart[ée]|[àa]\s+part|aside)(?!\p{L})(?:\s*,[^:：—–\-()[\]\n]{0,30})?\s*[:：—–-]\s*([^()[\]\n]+?)\s*[)\]]/giu;

export type AsideSegment = {
  kind: "public" | "aside";
  text: string;
};

export function splitAsides(content: string): AsideSegment[] {
  const segments: AsideSegment[] = [];
  let lastIndex = 0;
  for (const match of content.matchAll(ASIDE_PATTERN)) {
    if (match.index > lastIndex) {
      segments.push({ kind: "public", text: content.slice(lastIndex, match.index) });
    }
    segments.push({ kind: "aside", text: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) {
    segments.push({ kind: "public", text: content.slice(lastIndex) });
  }
  return segments;
}

/** Nombre d'apartés d'une réplique. */
export function countAsides(content: string): number {
  return [...content.matchAll(ASIDE_PATTERN)].length;
}

/**
 * Ce que la scène entend d'une réplique : tout sauf les apartés. Une réplique
 * faite d'un seul aparté donne une chaîne vide — les autres n'ont rien entendu.
 */
export function publicText(content: string): string {
  if (!countAsides(content)) return content;
  return content
    .replace(ASIDE_PATTERN, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export type RenderedSegment = {
  kind: "speech" | "action" | "aside";
  text: string;
};

/** Découpage complet pour l'affichage : apartés, puis actions dans le reste. */
export function splitMessage(content: string): RenderedSegment[] {
  return splitAsides(content).flatMap((segment): RenderedSegment[] =>
    segment.kind === "aside"
      ? [{ kind: "aside", text: segment.text }]
      : splitActions(segment.text),
  );
}

/**
 * Gestes déjà faits dans les dernières répliques des personnages, du plus
 * récent au plus ancien, sans doublon. Les nommer est plus efficace qu'un
 * vague « ne te répète pas » : sans eux, chacun refaisait le même « sourire
 * en coin » toutes les deux répliques.
 */
export function recentGestures(
  messages: readonly { role: string; kind?: string; content: string }[],
  { lines = 6, limit = 6, maxChars = 80 } = {},
): string[] {
  const gestures: string[] = [];
  const recent = messages
    .filter((m) => m.role === "assistant" && (m.kind ?? "speech") === "speech")
    .slice(-lines)
    .reverse();
  for (const message of recent) {
    for (const segment of splitMessage(message.content)) {
      if (segment.kind !== "action") continue;
      let text = segment.text.replace(/\s+/g, " ").trim().replace(/[.…]+$/, "");
      if (!text) continue;
      if (text.length > maxChars) text = `${text.slice(0, maxChars).trimEnd()}…`;
      if (gestures.some((g) => g.toLowerCase() === text.toLowerCase())) continue;
      gestures.push(text);
      if (gestures.length >= limit) return gestures;
    }
  }
  return gestures;
}

/** Un geste qui raconte la voix ou le souffle : de la narration de roman. */
const VOICE_GESTURE = /\b(voix|souffle|voice|breath)\b/i;

/**
 * Ne garde que le premier geste d'une réplique et retire ceux qui décrivent la
 * voix ou le souffle. La consigne seule ne suffit pas : un modèle hébergé
 * enchaînait trois didascalies par réplique (« *ma voix devient glaciale* »),
 * et chaque réplique de l'historique l'incitait à recommencer.
 *
 * En cours de flux (`streaming`), un geste encore ouvert sur la dernière ligne
 * est masqué jusqu'à sa fermeture : le texte montré ne fait que s'allonger.
 */
export function limitGestures(
  content: string,
  { max = 1, streaming = false } = {},
): string {
  let out = "";
  let kept = 0;
  let lastIndex = 0;
  for (const match of content.matchAll(ACTION_PATTERN)) {
    out += content.slice(lastIndex, match.index);
    lastIndex = match.index + match[0].length;
    if (kept < max && !VOICE_GESTURE.test(match[1])) {
      kept++;
      out += match[0];
    }
  }
  let rest = content.slice(lastIndex);
  if (streaming) {
    const open = rest.lastIndexOf("*");
    if (open >= 0 && !rest.slice(open).includes("\n")) rest = rest.slice(0, open);
  }
  out += rest;
  return out
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+/, "")
    .trimEnd();
}
