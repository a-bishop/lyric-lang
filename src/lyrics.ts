import { wordsIn } from "./pipeline/exercises";
import type { LyricsMatch } from "./types";
import { MAX_LYRICS_LENGTH } from "./validation";

const TIMEOUT_MS = 15_000;
const MAX_MATCHES = 6;
/** LRCLIB requires clients to identify themselves. */
const USER_AGENT = "song-lessons/1.0";

/** A problem that the person searching can do something about. */
export class SearchError extends Error {}

const LINK_SERVICES = [
  { hosts: /^((www|m|music)\.)?youtube\.com$|^youtu\.be$/, oembed: "https://www.youtube.com/oembed?format=json&url=" },
  { hosts: /^open\.spotify\.com$/, oembed: "https://open.spotify.com/oembed?url=" },
];

/** The service a link to a song belongs to, or undefined if it is not one the app can read. */
function serviceFor(link: string) {
  const url = URL.canParse(link) ? new URL(link) : undefined;
  return url?.protocol === "https:" ? LINK_SERVICES.find(({ hosts }) => hosts.test(url.hostname)) : undefined;
}

export const isSongUrl = (link: string): boolean => serviceFor(link) !== undefined;

/** Search terms from a page title such as "Artist - Song (Official Video) [HD] | Label". */
export function searchTerms(pageTitle: string, author = ""): string {
  const title = pageTitle.replace(/[([][^)\]]*[)\]]/g, " ").split("|")[0];
  const artist = author.replace(/ - Topic$|VEVO$/i, "");
  // Without a dash the title is only the song, and the channel is usually the artist.
  const text = /\s[-–—]\s/.test(title) ? title : `${title} ${artist}`;
  return text.replace(/\s+/g, " ").trim();
}

async function termsFromLink(link: string): Promise<string> {
  const service = serviceFor(link);
  if (!service) throw new SearchError("Use a YouTube or Spotify link, or type the song and artist.");
  const response = await fetch(service.oembed + encodeURIComponent(link), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new SearchError("Couldn't open that link. Type the song and artist instead.");
  const { title, author_name } = await response.json<{ title: string; author_name?: string }>();
  return searchTerms(title, author_name);
}

/** Removes what uploaders add to a song's name: the artist in front, and "(Official Video)" after it. */
function cleanTitle(trackName: string, artist: string): string {
  const withoutLabels = trackName.replace(/\s*[([][^)\]]*\b(official|video|audio|lyrics?)\b[^)\]]*[)\]]/gi, "").trim();
  const [first, ...rest] = withoutLabels.split(/\s+[-–—]\s+/);
  const title = rest.length > 0 && wordsIn(first).join(" ") === wordsIn(artist).join(" ") ? rest.join(" - ") : withoutLabels;
  return title || trackName;
}

/** Lyrics that differ only in spacing, punctuation or capitals are the same song listed twice. */
export function distinctMatches(
  results: { trackName: string; artistName: string; plainLyrics: string | null }[],
): LyricsMatch[] {
  const seen = new Set<string>();
  const matches: LyricsMatch[] = [];
  for (const { trackName, artistName, plainLyrics } of results) {
    const lyrics = plainLyrics?.trim();
    if (!lyrics || lyrics.length > MAX_LYRICS_LENGTH) continue;
    const title = cleanTitle(trackName, artistName);
    const keys = [wordsIn(lyrics).join(" "), wordsIn(`${artistName} / ${title}`).join(" ")];
    if (keys.some((key) => seen.has(key))) continue;
    keys.forEach((key) => seen.add(key));
    matches.push({ title, artist: artistName, lyrics });
  }
  return matches.slice(0, MAX_MATCHES);
}

/** Finds lyrics from a song and artist, or from text containing a link, such as a phone's share message. */
export async function findLyrics(query: string): Promise<{ songUrl?: string; matches: LyricsMatch[] }> {
  const songUrl = query.match(/https?:\/\/\S+/)?.[0];
  const terms = songUrl ? await termsFromLink(songUrl) : query;
  const response = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ q: terms })}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Lyrics search failed with status ${response.status}`);
  return { songUrl, matches: distinctMatches(await response.json()) };
}
