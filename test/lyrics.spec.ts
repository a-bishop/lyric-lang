import { createExecutionContext, env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { distinctMatches, isSongUrl, searchTerms } from "../src/lyrics";

const FOUND = [{ trackName: "Song", artistName: "Band", plainLyrics: "la la la" }];
let requested: URL[];
let replies: Record<string, () => Response>;

const search = (query: string, headers: HeadersInit = { Authorization: "Bearer test-api-key" }) =>
  worker.fetch(new Request(`https://lyric-lang.test/lyrics?${new URLSearchParams({ q: query })}`, { headers }), env, createExecutionContext());

beforeEach(() => {
  requested = [];
  replies = {
    "lrclib.net": () => Response.json(FOUND),
    "www.youtube.com": () => Response.json({ title: "Band - Song (Official Video)", author_name: "Some Label" }),
  };
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    requested.push(url);
    return replies[url.hostname]();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /lyrics", () => {
  it("needs an account", async () => {
    expect((await search("Band Song", {})).status).toBe(401);
    expect(requested).toEqual([]);
  });

  it("searches by name", async () => {
    expect(await (await search("Band Song")).json()).toEqual({ matches: [{ title: "Song", artist: "Band", lyrics: "la la la" }] });
    expect(requested[0].searchParams.get("q")).toBe("Band Song");
  });

  it("looks up a link inside a shared message and returns it", async () => {
    const link = "https://youtu.be/abc?si=1";
    expect(await (await search(`Listen to this! ${link}`)).json()).toMatchObject({ songUrl: link, matches: [{ title: "Song" }] });
    expect(requested[0].searchParams.get("url")).toBe(link);
    expect(requested[1].searchParams.get("q")).toBe("Band - Song");
  });

  it("never opens links to other sites", async () => {
    expect((await search("https://example.com/youtube.com")).status).toBe(400);
    expect(requested).toEqual([]);
  });

  it("says so when the lyrics service is down", async () => {
    replies["lrclib.net"] = () => Response.json({ message: "Too many requests" }, { status: 429 });
    expect((await search("Band Song")).status).toBe(502);
  });
});

describe("isSongUrl", () => {
  it.each(["https://youtu.be/a", "https://music.youtube.com/watch?v=a", "https://open.spotify.com/intl-es/track/a"])("accepts %s", (url) => {
    expect(isSongUrl(url)).toBe(true);
  });
  it.each(["https://youtube.com.evil.test/a", "https://notyoutube.com/a", "javascript:alert(1)//youtu.be", "http://youtu.be/a"])("rejects %s", (url) => {
    expect(isSongUrl(url)).toBe(false);
  });
});

describe("searchTerms", () => {
  it.each([
    ["Band - Song (Official Video) [4K] | Label", "Some Label", "Band - Song"],
    ["Song", "Band - Topic", "Song Band"],
    ["Song (Audio)", "BandVEVO", "Song Band"],
  ])("reads %s by %s", (title, author, terms) => {
    expect(searchTerms(title, author)).toBe(terms);
  });
});

describe("distinctMatches", () => {
  it("drops repeats and songs without lyrics", () => {
    const track = (trackName: string, artistName: string, plainLyrics: string | null) => ({ trackName, artistName, plainLyrics });
    const matches = distinctMatches([
      track("Instrumental", "Band", null),
      track("Song", "Band", "La la,\nla"),
      track("Band - Song (Live)", "Band", "la la la"),
      track("song", "BAND", "la la la la"),
      track("Another Band  - Song (Official Video)", "Another Band", "do re mi"),
      track("Song - Part 2 (Reprise)", "Band", "fa so la"),
    ]);
    expect(matches.map(({ artist, title }) => [artist, title])).toEqual([
      ["Band", "Song"],
      ["Another Band", "Song"],
      ["Band", "Song - Part 2 (Reprise)"],
    ]);
  });
});
