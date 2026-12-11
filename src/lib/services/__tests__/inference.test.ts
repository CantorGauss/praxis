import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_OUTPUT_TOKENS,
  DETECTED_CONTEXT_SAFETY_RATIO,
  effectiveMaxOutputTokens,
  resolveContextBudget,
  responseLengthInstruction,
  responseLengthPreset,
} from "../inference";
import { frPrompts } from "../../i18n/prompts";

describe("réglages d'inférence lisibles", () => {
  it("donne une limite déterministe aux anciennes personas sans limite", () => {
    expect(effectiveMaxOutputTokens(null)).toBe(DEFAULT_MAX_OUTPUT_TOKENS);
    expect(responseLengthPreset(null).id).toBe("normal");
  });

  it("conserve une limite personnalisée valide", () => {
    expect(effectiveMaxOutputTokens(2048)).toBe(2048);
  });

  it("rattache une ancienne valeur au choix le plus proche", () => {
    expect(responseLengthPreset(600).id).toBe("short");
    expect(responseLengthPreset(1200).id).toBe("normal");
    expect(responseLengthPreset(1900).id).toBe("long");
  });

  it("définit bref comme une ou deux phrases parlées, vivantes", () => {
    expect(responseLengthInstruction(512)).toContain("one or two sentences");
    expect(responseLengthInstruction(512, frPrompts)).toContain("une ou deux phrases");
    expect(responseLengthInstruction(512, frPrompts)).toContain("Courte mais vivante");
  });

  it("donne une cible à chaque preset, pour que normal ne devienne pas un paragraphe", () => {
    expect(responseLengthInstruction(1024)).toContain("one to three spoken sentences");
    expect(responseLengthInstruction(1024, frPrompts)).toContain("une à trois phrases parlées");
    expect(responseLengthInstruction(null, frPrompts)).toContain("une à trois phrases parlées");
  });

  it("ne fait pas de l'émotion une raison de s'étendre, même en long", () => {
    expect(responseLengthInstruction(1024, frPrompts)).toContain("on parle moins, pas plus");
    expect(responseLengthInstruction(2048, frPrompts)).toContain("même à quelque chose de grave");
    expect(responseLengthInstruction(2048, frPrompts)).toContain("pas un discours");
    expect(responseLengthInstruction(2048, frPrompts)).not.toContain("colère");
    expect(responseLengthInstruction(2048)).toContain("not a speech");
  });
});

describe("budget de contexte", () => {
  it("emploie la capacité annoncée par le serveur, avec une marge", () => {
    const budget = resolveContextBudget({ detected: 8192, fallback: 4096 });
    expect(budget.source).toBe("detected");
    expect(budget.detected).toBe(8192);
    expect(budget.tokens).toBe(Math.floor(8192 * DETECTED_CONTEXT_SAFETY_RATIO));
  });

  it("laisse la valeur saisie primer sur celle du serveur, sans marge", () => {
    const budget = resolveContextBudget({
      manual: 4096,
      detected: 32768,
      fallback: 8192,
    });
    expect(budget.source).toBe("manual");
    expect(budget.tokens).toBe(4096);
    // La valeur du serveur reste connue : les réglages l'affichent.
    expect(budget.detected).toBe(32768);
  });

  it("retombe sur le repli quand le serveur n'annonce rien", () => {
    const budget = resolveContextBudget({ fallback: 8192 });
    expect(budget.source).toBe("fallback");
    expect(budget.tokens).toBe(8192);
    expect(budget.detected).toBeUndefined();
  });

  it("ignore une capacité aberrante plutôt que de bâtir un budget nul", () => {
    expect(resolveContextBudget({ detected: 0, fallback: 8192 }).source).toBe(
      "fallback",
    );
    expect(resolveContextBudget({ manual: -1, fallback: 8192 }).source).toBe(
      "fallback",
    );
    expect(
      resolveContextBudget({ detected: Number.NaN, fallback: 8192 }).tokens,
    ).toBe(8192);
  });
});
