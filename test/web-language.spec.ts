import { describe, expect, it } from "vitest";
import { detectLanguage } from "../web/src/language";

describe("detectLanguage", () => {
  it.each([
    ["Spanish", "Todos me dicen el negro, Llorona, negro pero cariñoso"],
    ["German", "Die Gedanken sind frei, wer kann sie erraten? Sie fliehen vorbei"],
    ["Brazilian Portuguese", "A canoa virou, pois deixaram ela virar, foi por causa da Maria que não soube remar"],
    ["Brazilian Portuguese", "Ciranda, cirandinha, vamos todos cirandar, vamos dar a meia volta, volta e meia vamos dar"],
    ["French", "Au clair de la lune, mon ami Pierrot, prête-moi ta plume pour écrire un mot"],
    ["Japanese", "さくら さくら やよいの空は 見わたす限り かすみか雲か 匂いぞ出ずる いざや いざや 見にゆかん"],
  ])("recognises %s", async (language, text) => {
    expect(await detectLanguage(text)).toBe(language);
  });

  it.each(["", "la la la la", "Eu sei nadar bem", "12345 67890 !!!"])("does not guess from %j", async (text) => {
    expect(await detectLanguage(text)).toBeUndefined();
  });
});
