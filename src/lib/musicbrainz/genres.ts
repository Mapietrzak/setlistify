import { UserError } from '../errors';
import type { Tag } from './genreGroups';
import { genreGroup } from './genreGroups';

const API = 'https://musicbrainz.org/ws/2';
const SPOTIFY_ARTIST = 'https://open.spotify.com/artist/';
/** MusicBrainz takes 100, but this keeps the addresses to a safe length. */
const ARTISTS_PER_LOOKUP = 50;
/** MusicBrainz often turns requests away as busy. */
const MAX_ATTEMPTS = 8;
/** Its limit is one request a second. */
const GAP_MS = 1100;

/** Genre by Spotify artist ID, null when there isn't one. Only kept while the page is open. */
export type Genres = Map<string, string | null>;
const known: Genres = new Map();

interface RawUrl {
  resource: string;
  relations?: { artist?: { id: string } }[];
}

interface LookupOptions {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  gapMs?: number;
}

/** Look up artists' genres. After an error, trying again carries on from there. */
export async function findGenres(artistIds: string[], options: LookupOptions = {}): Promise<Genres> {
  const { onProgress, signal, gapMs = GAP_MS } = options;
  const ids = [...new Set(artistIds)];
  const missing = ids.filter((id) => !known.has(id));
  const report = () => onProgress?.(ids.filter((id) => known.has(id)).length, ids.length);
  report();

  for (let start = 0; start < missing.length; start += ARTISTS_PER_LOOKUP) {
    const batch = missing.slice(start, start + ARTISTS_PER_LOOKUP);
    const mbids = await findArtists(batch, gapMs, signal);
    const tags = await findTags([...new Set(mbids.values())], gapMs, signal);
    for (const id of batch) known.set(id, genreGroup(tags.get(mbids.get(id) ?? '') ?? []));
    report();
  }
  return known;
}

/** MusicBrainz artist IDs by Spotify artist ID, for those it links to Spotify. */
async function findArtists(spotifyIds: string[], gapMs: number, signal?: AbortSignal): Promise<Map<string, string>> {
  const params = new URLSearchParams({ inc: 'artist-rels', fmt: 'json' });
  for (const id of spotifyIds) params.append('resource', SPOTIFY_ARTIST + id);
  const result = (await get(`url?${params}`, gapMs, signal)) as { urls?: RawUrl[] } | RawUrl | null;
  // Asking for one address gives that address alone instead of a list.
  const urls = !result ? [] : 'resource' in result ? [result] : (result.urls ?? []);
  return new Map(
    urls.flatMap(({ resource, relations }) => {
      const mbid = relations?.find(({ artist }) => artist)?.artist?.id;
      return mbid ? [[resource.slice(SPOTIFY_ARTIST.length), mbid] as const] : [];
    }),
  );
}

async function findTags(mbids: string[], gapMs: number, signal?: AbortSignal): Promise<Map<string, Tag[]>> {
  if (mbids.length === 0) return new Map();
  const params = new URLSearchParams({ query: `arid:(${mbids.join(' OR ')})`, limit: '100', fmt: 'json' });
  const result = (await get(`artist?${params}`, gapMs, signal)) as { artists?: { id: string; tags?: Tag[] }[] } | null;
  return new Map((result?.artists ?? []).map(({ id, tags = [] }) => [id, tags]));
}

let lastRequest = 0;

/** Null when MusicBrainz has nothing there. */
async function get(path: string, gapMs: number, signal?: AbortSignal): Promise<unknown> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const wait = lastRequest + gapMs * Math.min(attempt, 4) - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    signal?.throwIfAborted();
    lastRequest = Date.now();
    try {
      const timeout = AbortSignal.timeout(20_000);
      const response = await fetch(`${API}/${path}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      if (response.ok) return await response.json();
      if (response.status === 404) return null;
    } catch {
      // Being turned away can look like a network error, so try again either way.
      signal?.throwIfAborted();
    }
  }
  throw new UserError("Couldn't get genres from MusicBrainz, which may be busy. Try again to carry on from here.");
}
