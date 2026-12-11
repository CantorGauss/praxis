import { describe, expect, it } from "vitest";
import {
  condenseLine,
  countAsides,
  limitGestures,
  publicText,
  splitActions,
  splitAsides,
  splitMessage, recentGestures } from "../messageFormat";

describe("splitActions", () => {
  it("sépare paroles et actions", () => {
    expect(
      splitActions("Bonjour. *sourit doucement* Comment vas-tu ?"),
    ).toEqual([
      { kind: "speech", text: "Bonjour. " },
      { kind: "action", text: "sourit doucement" },
      { kind: "speech", text: " Comment vas-tu ?" },
    ]);
  });

  it("gère un message entièrement en action", () => {
    expect(splitActions("*rit aux éclats*")).toEqual([
      { kind: "action", text: "rit aux éclats" },
    ]);
  });

  it("gère plusieurs actions", () => {
    const segments = splitActions("*entre* Salut ! *s'assoit*");
    expect(segments.filter((s) => s.kind === "action")).toHaveLength(2);
  });

  it("laisse un astérisque non refermé en texte normal (streaming)", () => {
    expect(splitActions("Je pense que *tout va")).toEqual([
      { kind: "speech", text: "Je pense que *tout va" },
    ]);
  });

  it("ne traverse pas les sauts de ligne", () => {
    expect(splitActions("a *ligne\nsuivante* b")).toEqual([
      { kind: "speech", text: "a *ligne\nsuivante* b" },
    ]);
  });

  it("retourne une liste vide pour un message vide", () => {
    expect(splitActions("")).toEqual([]);
  });

  it("laisse le gras **texte** essentiellement intact", () => {
    const segments = splitActions("**important**");
    expect(segments.map((s) => s.text).join("")).toContain("important");
  });
});

describe("apartés", () => {
  it("repère les apartés en français et en anglais", () => {
    expect(splitAsides("Bien sûr ! (aparté : jamais de la vie) On y va ?")).toEqual([
      { kind: "public", text: "Bien sûr ! " },
      { kind: "aside", text: "jamais de la vie" },
      { kind: "public", text: " On y va ?" },
    ]);
    expect(countAsides("[Aside: she knows] Fine.")).toBe(1);
    expect(countAsides("(À part, au public — il ne se doute de rien)")).toBe(1);
    expect(countAsides("(en aparté : quelle horreur)")).toBe(1);
  });

  it("laisse tranquilles les parenthèses ordinaires", () => {
    expect(countAsides("(à part ça, tout va bien)")).toBe(0);
    expect(countAsides("(aside from that - fine)")).toBe(0);
    expect(countAsides("(apartement : 3e étage)")).toBe(0);
  });

  it("n'en voit pas tant que la parenthèse n'est pas refermée", () => {
    expect(countAsides("Oui. (aparté : en fait")).toBe(0);
  });

  it("retire les apartés de ce que la scène entend", () => {
    expect(publicText("Avec plaisir ! (aparté : je le déteste) Je prends une part.")).toBe(
      "Avec plaisir ! Je prends une part.",
    );
    expect(publicText("(aparté : personne ne m'écoute)")).toBe("");
    // La typographie française n'est pas touchée.
    expect(publicText("Vraiment ? (aparté : non) D'accord !")).toBe("Vraiment ? D'accord !");
  });

  it("découpe paroles, actions et apartés pour l'affichage", () => {
    expect(splitMessage("*sourit* Merci. (aparté : enfin)")).toEqual([
      { kind: "action", text: "sourit" },
      { kind: "speech", text: " Merci. " },
      { kind: "aside", text: "enfin" },
    ]);
  });
});

describe("recentGestures", () => {
  const line = (content: string, role = "assistant", kind = "speech") => ({ role, kind, content });

  it("liste les gestes des dernières répliques, du plus récent, sans doublon", () => {
    expect(
      recentGestures([
        line("*sourit en coin* Allez."),
        line("*pose ses clés* Je rentre.", "user"),
        line("(Scène : la porte claque)", "user", "narration"),
        line("*hausse les épaules.* Bof. *Sourit en coin*"),
        line("Sans geste."),
      ]),
    ).toEqual(["hausse les épaules", "Sourit en coin"]);
  });

  it("ne remonte que quelques répliques, plafonne et raccourcit", () => {
    const old = line("*geste ancien* Hier.");
    const recent = Array.from({ length: 6 }, (_, i) => line(`*geste ${i}* Ligne.`));
    const gestures = recentGestures([old, ...recent], { limit: 4 });
    expect(gestures).toEqual(["geste 5", "geste 4", "geste 3", "geste 2"]);
    const [long] = recentGestures([line(`*${"très ".repeat(40)}long* Oui.`)]);
    expect(long.length).toBeLessThanOrEqual(81);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("limitGestures", () => {
  it("garde le premier geste et retire les suivants, en ligne ou seuls sur leur ligne", () => {
    const raw =
      "*croise les bras*\n\nTu sais ce que ça veut dire ?\n\n*s'avance d'un pas*\n\n" +
      "Mais si tu refuses... *sourit, sans chaleur* je te détruis. Pigé ?";
    expect(limitGestures(raw)).toBe(
      "*croise les bras*\n\nTu sais ce que ça veut dire ?\n\nMais si tu refuses... je te détruis. Pigé ?",
    );
  });

  it("retire les gestes qui racontent la voix ou le souffle, sans les compter", () => {
    expect(limitGestures("*ma voix est blanche*\n\nJeff.\n\n*pose son verre*\n\nAssez.")).toBe(
      "Jeff.\n\n*pose son verre*\n\nAssez.",
    );
    expect(limitGestures("*her voice drops* Fine. *leaves*")).toBe("Fine. *leaves*");
  });

  it("ne touche pas une réplique sans geste", () => {
    expect(limitGestures("Non. Pas ce soir, Jeff.")).toBe("Non. Pas ce soir, Jeff.");
  });

  it("en cours de flux, masque un geste ouvert et ne fait que s'allonger", () => {
    const full = "*croise les bras* Bon.\n\n*s'avance d'un pas, lentement* Alors voilà le deal.";
    let previous = "";
    for (let i = 1; i <= full.length; i++) {
      const shown = limitGestures(full.slice(0, i), { streaming: true });
      expect(shown.startsWith(previous)).toBe(true);
      expect(shown).not.toContain("s'avance");
      previous = shown;
    }
    expect(limitGestures(full)).toBe("*croise les bras* Bon.\n\nAlors voilà le deal.");
  });
});

describe("condenseLine", () => {
  const words = (n: number, w = "mot") => Array.from({ length: n }, () => w).join(" ");

  it("laisse intacte une réplique sous le seuil", () => {
    const line = "*pose son sac* Bon. On en parle, ou tu préfères faire la tête ?";
    expect(condenseLine(line)).toBe(line);
  });

  it("garde les premières phrases puis la dernière", () => {
    const line = `Début. ${words(20)}. ${words(20)}. ${words(20)}. Je pars.`;
    expect(condenseLine(line)).toBe(`Début. ${words(20)}. Je pars.`);
  });

  it("ne coupe jamais un geste ni un aparté", () => {
    const line =
      `*prend son sac. lentement* Bon. (aparté : il m'énerve. vraiment.) ${words(25)}. ${words(25)}. Salut.`;
    const out = condenseLine(line);
    expect(out.startsWith("*prend son sac. lentement* Bon. (aparté : il m'énerve. vraiment.)")).toBe(true);
    expect(out.endsWith("Salut.")).toBe(true);
    expect(out.split("*").length).toBe(3);
  });

  it("garde les points de suspension d'ouverture", () => {
    const line = `...Quoi ? ${words(30)}. ${words(30)}. Non.`;
    expect(condenseLine(line).startsWith("...Quoi ?")).toBe(true);
  });

  it("laisse entière une longue phrase unique, faute de coupure propre", () => {
    const line = words(60);
    expect(condenseLine(line)).toBe(line);
  });
});
