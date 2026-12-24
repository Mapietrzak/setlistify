import type { Track } from '../spotify/api';

/** A song to look for. */
export interface WantedSong {
  title: string;
  performer: string;
  /** The original artist, when this is a cover. */
  coverOf: string | null;
}

export interface Match {
  /** The best track, or null if nothing fits. */
  track: Track | null;
  /** False when the pick is a guess the user should look at. */
  sure: boolean;
  /** Everything that could be right, best first. Includes `track`. */
  options: Track[];
}

export type Search = (query: string) => Promise<Track[]>;

const EXACT = 100;
const SURE = 80;

/** Extra words Spotify adds to a title without it being a different recording. */
const SAME_RECORDING =
  /\b(remaster(ed)?|mono|stereo|album version|single version|original version|deluxe|feat|ft|featuring|with|from)\b/i;
export const NOT_THE_ORIGINAL =
  /\b(live|demo|remix|mix|acoustic|instrumental|karaoke|edit|session|sessions|rehearsal|outtake|unplugged)\b/i;

/** Lowercase, without accents, punctuation or extra spaces. Letters and digits from any script are kept. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/&/g, ' and ')
    .replace(/[-:–—()[\]/]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArtist(name: string): string {
  return normalize(name).replace(/^the (?=.)/, '');
}

/** Split "Song - Live at Wembley" or "Song (feat. Someone)" into the song and the extra part. */
export function splitTitle(title: string): { base: string; extra: string } {
  const at = title.search(/\s[-–—]\s|\s[([]/);
  return at > 0 ? { base: title.slice(0, at), extra: title.slice(at) } : { base: title, extra: '' };
}

/** How well a track fits, from 0 (not this song) to 100. */
export function scoreTrack(track: Track, title: string, artist: string): number {
  const wantedArtist = normalizeArtist(artist);
  if (!track.artists.some((name) => normalizeArtist(name) === wantedArtist)) return 0;
  const wanted = normalize(title);
  const found = normalize(track.title);
  if (!wanted || !found) return 0;

  // Between equal titles, prefer the studio album over a live one.
  const livePenalty = NOT_THE_ORIGINAL.test(track.album) && !NOT_THE_ORIGINAL.test(title) ? 5 : 0;
  if (found === wanted) return EXACT - livePenalty;

  const { base, extra } = splitTitle(track.title);
  if (normalize(base) === wanted) {
    if (NOT_THE_ORIGINAL.test(extra)) return 60 - livePenalty;
    return (SAME_RECORDING.test(extra) ? 90 : 70) - livePenalty;
  }
  if (normalize(splitTitle(title).base) === normalize(base)) return 50 - livePenalty;
  // Whole words only, so "One" doesn't match "Someone".
  if (` ${found} `.includes(` ${wanted} `) || ` ${wanted} `.includes(` ${found} `)) return 30 - livePenalty;
  return 0;
}

/** Find the track for a song. Covers use the original artist's version, then the performer's own. */
export async function matchSong(search: Search, song: WantedSong): Promise<Match> {
  const own = findBy(search, song.title, song.performer);
  if (!song.coverOf || normalizeArtist(song.coverOf) === normalizeArtist(song.performer)) return toMatch(await own);

  const [original, performed] = await Promise.all([findBy(search, song.title, song.coverOf), own]);
  // A confident recording by the performer beats a doubtful one by the original artist.
  const performedFirst = (performed[0]?.score ?? 0) >= SURE && (original[0]?.score ?? 0) < SURE;
  return toMatch(performedFirst ? [...performed, ...original] : [...original, ...performed]);
}

interface Scored {
  track: Track;
  score: number;
}

/** Search from most to least specific, stopping once there's a sure match. */
async function findBy(search: Search, title: string, artist: string): Promise<Scored[]> {
  if (!normalize(title)) return [];
  const found = new Map<string, Scored>();
  for (const query of [`track:${title} artist:${artist}`, `${title} ${artist}`, title]) {
    for (const track of await search(query)) {
      const score = scoreTrack(track, title, artist);
      if (score > 0 && !found.has(track.id)) found.set(track.id, { track, score });
    }
    if ([...found.values()].some(({ score }) => score >= SURE)) break;
  }
  // The sort is stable, so Spotify's order decides between equal scores.
  return [...found.values()].sort((a, b) => b.score - a.score);
}

function toMatch(scored: Scored[]): Match {
  const options = [...new Map(scored.map(({ track }) => [track.id, track])).values()];
  return { track: options[0] ?? null, sure: (scored[0]?.score ?? 0) >= SURE, options };
}

/** Match songs a few at a time, reporting each as it's done. Stops early once `signal` is aborted. */
export async function matchSongs(
  search: Search,
  songs: WantedSong[],
  onMatch: (index: number, match: Match) => void,
  signal: AbortSignal,
  concurrency = 4,
): Promise<void> {
  let next = 0;
  let failed = false;
  async function worker() {
    while (next < songs.length && !failed && !signal.aborted) {
      const index = next++;
      try {
        const match = await matchSong(search, songs[index]!);
        if (!signal.aborted) onMatch(index, match);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, songs.length) }, worker));
}
