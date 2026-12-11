/**
 * Exemples de répliques d'un personnage : ce qui lui donne sa voix.
 *
 * Une fiche dit comment un personnage parle ; quelques répliques le montrent,
 * et un modèle imite bien mieux qu'il n'obéit. Sans elles, tous les
 * personnages finissaient par parler pareil : avec la voix par défaut du
 * modèle, quelles que soient les consignes de style.
 *
 * Forme stockée : de petits échanges séparés par une ligne vide, chaque ligne
 * préfixée de son locuteur (« Anna : … »). C'est le `mes_example` des cartes
 * SillyTavern, sans ses balises <START> ni ses macros.
 */

/** Les échanges, séparés par une ligne vide ou par une balise <START>. */
export function exampleBlocks(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n|<START>/i)
    .map((block) => block.trim())
    .filter(Boolean);
}

/** Forme stockée : les échanges séparés par une ligne vide ; null s'il n'y a rien. */
export function normalizeSpeechExamples(text: string | null | undefined): string | null {
  const blocks = exampleBlocks(text);
  return blocks.length > 0 ? blocks.join("\n\n") : null;
}

/**
 * Les échanges qui tiennent dans le budget, dans leur ordre. Un échange n'est
 * jamais coupé : à moitié, il ne montre plus rien. Un échange trop long est
 * sauté, les suivants peuvent encore tenir.
 */
export function selectSpeechExamples(
  text: string | null | undefined,
  budgetTokens: number,
  estimateTokens: (text: string) => number,
): string | null {
  const kept: string[] = [];
  let used = 0;
  for (const block of exampleBlocks(text)) {
    const cost = estimateTokens(block) + 1;
    if (used + cost > budgetTokens) continue;
    kept.push(block);
    used += cost;
  }
  return kept.length > 0 ? kept.join("\n\n") : null;
}
