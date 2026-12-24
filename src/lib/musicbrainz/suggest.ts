import type { Artist } from '../setlistfm/parse';

const SEARCH_URL = 'https://musicbrainz.org/ws/2/artist';
/** Out of 100. Lower ones are rarely what was meant. */
const MIN_SCORE = 60;
const MAX_SUGGESTIONS = 3;
/** MusicBrainz often turns away more than half of requests as busy, so a couple of tries isn't enough. */
const MAX_ATTEMPTS = 5;

interface RawResult {
  artists?: { id: string; name: string; score: number; disambiguation?: string }[];
}

/**
 * Artists with names spelled like this one, for when setlist.fm finds nothing. setlist.fm uses the same IDs.
 * Suggestions are a bonus, so any problem just means none.
 */
export async function suggestArtists(name: string, retryMs = 1200): Promise<Artist[]> {
  const query = fuzzyQuery(name);
  if (!query) return [];
  const params = new URLSearchParams({ query, fmt: 'json', limit: '10' });
  try {
    let response = await search(params);
    // The wait keeps within MusicBrainz's limit of one request a second.
    for (let attempt = 1; response.status === 503 && attempt < MAX_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, retryMs));
      response = await search(params);
    }
    if (!response.ok) return [];
    const { artists = [] } = (await response.json()) as RawResult;
    return artists
      .filter(({ score }) => score >= MIN_SCORE)
      .slice(0, MAX_SUGGESTIONS)
      .map(({ id, name, disambiguation = '' }) => ({ mbid: id, name, disambiguation }));
  } catch {
    return [];
  }
}

/** Every word, allowing misspellings in all but the shortest. */
export function fuzzyQuery(name: string): string {
  // Lowercase, because AND, OR and NOT are commands in capitals.
  const words = name.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.length ? `artist:(${words.map((word) => (word.length > 3 ? `${word}~` : word)).join(' AND ')})` : '';
}

function search(params: URLSearchParams): Promise<Response> {
  return fetch(`${SEARCH_URL}?${params}`, { signal: AbortSignal.timeout(8000) });
}
