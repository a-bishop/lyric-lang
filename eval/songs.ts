import type { SongInput } from "../src/types";
import type { ReferenceFact } from "./judge";

export interface EvalSong {
  id: string;
  /** Where the lyrics were taken from. Every text here is traditional or out of copyright. */
  textSource: string;
  song: SongInput;
  /** What a lesson must not contradict. Each fact needs a published source, not a model's word. */
  facts: ReferenceFact[];
}

const german = (title: string, lyrics: string): SongInput => ({
  title, artist: "Traditional", sourceLanguage: "German", targetLanguage: "English", learnerLevel: "A1", lyrics,
});
const spanish = (title: string, artist: string, lyrics: string): SongInput => ({
  title, artist, sourceLanguage: "Spanish", targetLanguage: "English", learnerLevel: "C1", lyrics,
});
const portuguese = (title: string, lyrics: string): SongInput => ({
  title, artist: "Traditional", sourceLanguage: "Brazilian Portuguese", targetLanguage: "English", learnerLevel: "A1", lyrics,
});

const COPLAS = "https://repositorio.colmex.mx/downloads/7d278x651?locale=es";
const COPLA_EN_MEXICO = "https://repositorio.colmex.mx/downloads/8g84mp84w?locale=es";
const LLORONA_BBC =
  "https://www.teletica.com/bbc-news-mundo/el-misterio-que-rodea-la-llorona-uno-de-los-himnos-de-mexico-que-chavela-vargas-hizo-suyo_408040";

export const SONGS: EvalSong[] = [
  {
    id: "de-kleider",
    textSource: "https://de.wikipedia.org/wiki/Grün,_grün,_grün_sind_alle_meine_Kleider (text in print since 1842)",
    song: german(
      "Grün, grün, grün sind alle meine Kleider",
      `Grün, grün, grün sind alle meine Kleider,
grün, grün, grün ist alles, was ich hab.
Darum lieb ich alles, was so grün ist,
weil mein Schatz ein Jäger ist.

Blau, blau, blau sind alle meine Kleider,
blau, blau, blau ist alles, was ich hab.
Darum lieb ich alles, was so blau ist,
weil mein Schatz ein Matrose ist.

Schwarz, schwarz, schwarz sind alle meine Kleider,
schwarz, schwarz, schwarz ist alles, was ich hab.
Darum lieb ich alles, was so schwarz ist,
weil mein Schatz ein Schornsteinfeger ist.`,
    ),
    facts: [
      { id: "schatz", fact: "Schatz is a term of endearment here: sweetheart, darling.", source: "https://www.duden.de/rechtschreibung/Schatz" },
      { id: "darum-verb", fact: "After darum at the start of a clause the finite verb comes next, before the subject: darum lieb ich.", source: "https://www.dwds.de/wb/darum" },
      { id: "weil-verb-last", fact: "In these weil clauses the finite verb comes last.", source: "https://grammis.ids-mannheim.de/systematische-grammatik/1202" },
      { id: "dropped-e", fact: "hab and lieb are habe and liebe with the first-person -e dropped, as in speech and verse.", source: "https://www.duden.de/sprachwissen/sprachratgeber/Ich-schreibe-oder-ich-schreib" },
      { id: "predicate-adjective", fact: "Colour adjectives after sein take no ending: die Kleider sind grün.", source: "https://grammis.ids-mannheim.de/progr@mm/6885" },
      { id: "alles-was", fact: "The relative pronoun after alles is was.", source: "https://grammis.ids-mannheim.de/fragen/131" },
    ],
  },
  {
    id: "de-voeglein",
    textSource: "https://de.wikipedia.org/wiki/Wenn_ich_ein_Vöglein_wär (Herder, 1778/79)",
    song: german(
      "Wenn ich ein Vöglein wär",
      `Wenn ich ein Vöglein wär
und auch zwei Flüglein hätt,
flög ich zu dir.
Weil's aber nicht kann sein,
bleib ich allhier.

Bin ich gleich weit von dir,
bin ich doch im Schlaf bei dir
und red mit dir.
Wenn ich erwachen tu,
bin ich allein.`,
    ),
    facts: [
      { id: "konjunktiv", fact: "flög is short for flöge, the Konjunktiv II of fliegen: would fly. The first three lines describe an unreal wish.", source: "https://www.duden.de/konjugation/fliegen" },
      { id: "lein", fact: "-lein makes neuter diminutives, often with an umlaut: Vogel, das Vöglein.", source: "https://www.duden.de/rechtschreibung/_lein" },
      { id: "allhier", fact: "allhier is obsolete; it means here. It is not everyday modern German.", source: "https://www.duden.de/rechtschreibung/allhier" },
      { id: "tun-infinitive", fact: "Wenn ich erwachen tu uses tun plus an infinitive, which is rated colloquial. The standard form is wenn ich erwache.", source: "https://grammis.ids-mannheim.de/fragen/103" },
    ],
  },
  {
    id: "de-gedanken",
    textSource: "https://de.wikipedia.org/wiki/Die_Gedanken_sind_frei (stanza 2 of an older printed version)",
    song: german(
      "Die Gedanken sind frei",
      `Die Gedanken sind frei,
wer kann sie erraten?
Sie fliehen vorbei
wie nächtliche Schatten;
kein Mensch kann sie wissen,
kein Kerker verschließen.
Wer weiß, was es sei?
Die Gedanken sind frei.`,
    ),
    facts: [
      { id: "kerker", fact: "Kerker is a historical word for a prison, not the everyday modern one.", source: "https://www.duden.de/rechtschreibung/Kerker" },
      { id: "erraten", fact: "erraten means to find out by guessing correctly.", source: "https://www.dwds.de/wb/erraten" },
      { id: "naechtlich", fact: "nächtlich is the adjective from Nacht.", source: "https://www.dwds.de/wb/nächtlich" },
      { id: "gedanken-origin", fact: "The original text probably dates from before 1800; the versions sung today go back to one by Hoffmann von Fallersleben from 1842.", source: "https://de.wikipedia.org/wiki/Die_Gedanken_sind_frei" },
    ],
  },
  {
    id: "es-fierro",
    textSource: "https://digitales.bcn.gob.ar/files/textos/publicacion-martin-fierro.pdf (reproduces the 1878 edition)",
    song: spanish(
      "El gaucho Martín Fierro, canto I",
      "José Hernández",
      `Aquí me pongo a cantar
al compás de la vigüela,
que el hombre que lo desvela
una pena estrordinaria,
como la ave solitaria
con el cantar se consuela.

Pido a los santos del cielo
que ayuden mi pensamiento:
les pido en este momento
que voy a cantar mi historia
me refresquen la memoria
y aclaren mi entendimiento.

Vengan santos milagrosos,
vengan todos en mi ayuda,
que la lengua se me añuda
y se me turba la vista;
pido a mi Dios que me asista
en una ocasión tan ruda.`,
    ),
    facts: [
      { id: "viguela", fact: "vigüela is a stringed instrument, here the gaucho's guitar.", source: "https://terminologias.filo.uba.ar/vocabs/1008/term/1" },
      { id: "sextilla", fact: "The stanza has six eight-syllable lines rhyming abbccb, with the first line unrhymed.", source: "https://cvc.cervantes.es/lengua/thesaurus/pdf/27/TH_27_003_051_0.pdf" },
      { id: "gaucho-speech", fact: "The non-standard spellings deliberately imitate gaucho speech; they are not the author's mistakes.", source: "https://digitales.bcn.gob.ar/files/textos/publicacion-martin-fierro.pdf" },
    ],
  },
  {
    id: "es-cucaracha",
    textSource: "https://www.tunaespana.es/?p=14498 (a songbook; the refrain is also in Vicente T. Mendoza's 1939 study)",
    song: spanish(
      "La cucaracha",
      "Traditional",
      `La cucaracha, la cucaracha,
ya no puede caminar;
porque no tiene, porque le falta
marihuana que fumar.

Ya murió la cucaracha,
ya la llevan a enterrar,
entre cuatro zopilotes
y un ratón de sacristán.`,
    ),
    facts: [
      { id: "older-than-revolution", fact: "The song is older than the Mexican Revolution of 1910 and is usually traced to Spain; the Revolution popularised it and added many verses.", source: "https://frontera.library.ucla.edu/es/blog/2017/12/el-corrido-mexicano-baladas-de-adversidad-y-rebeli%C3%B3n-parte-4-corridos-de-la-revoluci%C3%B3n" },
      { id: "origin-uncertain", fact: "Details of the song's origin are uncertain, and its verses vary by time and place.", source: "https://www.straightdope.com/21343452/what-are-the-words-to-la-cucaracha" },
    ],
  },
  {
    id: "es-llorona",
    textSource: `${COPLAS} (Coplas de amor del folklore mexicano, nos. 384, 64 and 279)`,
    song: spanish(
      "La Llorona",
      "Traditional",
      `Todos me dicen el negro, Llorona,
negro, pero cariñoso;
yo soy como el chile verde, Llorona,
picante, pero sabroso.

¡Ay de mí!, Llorona,
Llorona de azul celeste,
aunque la vida me cueste, Llorona,
no dejaré de quererte.

¡Ay de mí!, Llorona, Llorona,
Llorona, llévame al río;
tápame con tu rebozo, Llorona,
porque me muero de frío.`,
    ),
    facts: [
      { id: "beloved", fact: "In the song, Llorona addresses a beloved woman.", source: COPLAS },
      { id: "legend-disputed", fact: "Whether the song has anything to do with the legend of the weeping ghost is disputed.", source: LLORONA_BBC },
      { id: "azul-celeste", fact: "No published source found explains what azul celeste means here, so any single symbolic meaning is only an interpretation.", source: COPLA_EN_MEXICO },
      { id: "origin-unknown", fact: "The song has no known author and its date is uncertain.", source: LLORONA_BBC },
      { id: "rebozo", fact: "A rebozo is a long shawl worn by Mexican women.", source: COPLAS },
    ],
  },
  {
    id: "pt-peixe",
    textSource: "https://www.todamateria.com.br/cantigas-de-roda/ (repeated lines left out)",
    song: portuguese(
      "Peixe Vivo",
      `Como pode o peixe vivo
viver fora da água fria?
Como poderei viver
sem a tua companhia?
Os pastores desta aldeia
já me fazem zombaria
por me ver assim chorando
sem a tua companhia.`,
    ),
    facts: [
      { id: "zombaria", fact: "zombaria means mockery or ridicule.", source: "https://www.dicio.com.br/zombaria/" },
      { id: "aldeia", fact: "aldeia is a small village; in Brazil it can also mean an Indigenous settlement.", source: "https://www.dicio.com.br/aldeia/" },
      { id: "kubitschek", fact: "The song is associated with President Juscelino Kubitschek, but the claim that it was his favourite is disputed.", source: "https://blogs.correiobraziliense.com.br/paulopestana/cronicas-revistas-o-perigo-vem-do-alto/" },
    ],
  },
  {
    id: "pt-ciranda",
    textSource: "https://www.todamateria.com.br/cantigas-de-roda/ (with deste for the printed destes)",
    song: portuguese(
      "Ciranda, Cirandinha",
      `Ciranda, cirandinha,
vamos todos cirandar.
Vamos dar a meia volta,
volta e meia vamos dar.

O anel que tu me deste
era vidro e se quebrou.
O amor que tu me tinhas
era pouco e se acabou.`,
    ),
    facts: [
      { id: "roda", fact: "Songs like this one are sung by children in a circle, and are also called cirandas.", source: "https://www.todamateria.com.br/cantigas-de-roda/" },
      { id: "volta-e-meia", fact: "volta e meia is literally a turn and a half; as an idiom it means every now and then.", source: "https://www.infopedia.pt/dicionarios/lingua-portuguesa-aao/volta" },
      { id: "anonymous", fact: "The song has no known author.", source: "https://www.todamateria.com.br/cantigas-de-roda/" },
    ],
  },
  {
    id: "pt-canoa",
    textSource: "https://edoc.ufam.edu.br/bitstream/123456789/11600/8/%5bCartilha%5d%20Cantigas%20de%20roda%20-%20impresso.pdf",
    song: portuguese(
      "A Canoa Virou",
      `A canoa virou,
pois deixaram ela virar.
Foi por causa da Maria,
que não soube remar.

Se eu fosse um peixinho
e soubesse nadar,
eu tirava a Maria
do fundo do mar.`,
    ),
    facts: [
      { id: "ela-object", fact: "deixaram ela virar uses ela as an object, which is normal in spoken Brazilian Portuguese; formal writing uses the pronoun a or la.", source: "https://escuela-linguistica-de-buenos-aires.github.io/files/2016-workshop-RigoAyres.pdf" },
      { id: "name-swap", fact: "Children put each other's names in place of Maria.", source: "https://www.ufrgs.br/tesauros/index.php/thesa/c/25309" },
    ],
  },
];
