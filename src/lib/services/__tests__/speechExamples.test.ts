import { describe, expect, it } from "vitest";
import {
  exampleBlocks,
  normalizeSpeechExamples,
  selectSpeechExamples,
} from "../speechExamples";

const estimate = (text: string) => Math.ceil(text.length / 4);

describe("exampleBlocks", () => {
  it("sépare les échanges sur une ligne vide ou une balise <START>", () => {
    expect(
      exampleBlocks("<START>\nAnna : Salut.\nJeff : Salut.\n<start>\nAnna : Bon.\n\n \n\nAnna : Bref."),
    ).toEqual(["Anna : Salut.\nJeff : Salut.", "Anna : Bon.", "Anna : Bref."]);
    expect(exampleBlocks(null)).toEqual([]);
  });
});

describe("normalizeSpeechExamples", () => {
  it("garde une ligne vide entre échanges, et null quand il n'y a rien", () => {
    expect(normalizeSpeechExamples("\r\nAnna : Oui.\r\n\r\n\r\nAnna : Non.\r\n")).toBe(
      "Anna : Oui.\n\nAnna : Non.",
    );
    expect(normalizeSpeechExamples("  \n<START>\n ")).toBeNull();
  });
});

describe("selectSpeechExamples", () => {
  it("garde l'ordre et saute un échange trop long sans le couper", () => {
    const text = `Anna : Un.\n\nAnna : ${"long ".repeat(50)}\n\nAnna : Trois.`;
    expect(selectSpeechExamples(text, 20, estimate)).toBe("Anna : Un.\n\nAnna : Trois.");
    expect(selectSpeechExamples(text, 2, estimate)).toBeNull();
  });
});
