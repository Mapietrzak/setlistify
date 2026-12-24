import { UserError } from '../errors';
import { getSettings } from '../storage/settings';
import type { Artist, RawArtist, RawSetlist, Show } from './parse';
import { flipDate, parseArtist, parseSetlist } from './parse';
import { requestSetlistfm } from './request';

const CACHE_MS = 10 * 60_000;
/** Pages to look through for shows with songs before asking the user to load more. */
const MAX_EMPTY_PAGES = 3;
/** Setlists are often filled in days later, so recent shows are listed even without songs. */
const RECENT_DAYS = 30;

interface SetlistPage {
  setlist?: RawSetlist[];
  total: number;
  itemsPerPage: number;
}

export interface ShowFilters {
  year: string;
  city: string;
}

export interface ShowPage {
  shows: Show[];
  nextPage: number | null;
}

/** Recent answers, so going back a page is instant and doesn't use up the key's allowance. */
const cache = new Map<string, { expires: number; result: Promise<unknown> }>();

function get<T>(path: string, params: Record<string, string> = {}): Promise<T | null> {
  const key = getSettings().setlistfmKey;
  if (!key) return Promise.reject(new UserError('Add your setlist.fm key first.'));

  const id = `${path}?${new URLSearchParams(params)}`;
  const cached = cache.get(id);
  if (cached && cached.expires > Date.now()) return cached.result as Promise<T | null>;

  const result = requestSetlistfm<T>(path, params, { key });
  cache.set(id, { expires: Date.now() + CACHE_MS, result });
  result.catch(() => cache.delete(id));
  return result;
}

/** Artists matching a name, most relevant first. */
export async function searchArtists(name: string): Promise<Artist[]> {
  const data = await get<{ artist?: RawArtist[] }>('/search/artists', { artistName: name, sort: 'relevance' });
  return (data?.artist ?? []).map(parseArtist);
}

export async function getArtist(mbid: string): Promise<Artist> {
  const data = await get<RawArtist>(`/artist/${encodeURIComponent(mbid)}`);
  if (!data) throw new UserError("setlist.fm doesn't have that artist.");
  return parseArtist(data);
}

/** An artist's past shows that have songs listed, or are recent, newest first. */
export async function getShows(mbid: string, filters: ShowFilters, startPage = 1): Promise<ShowPage> {
  const today = localIsoDate();
  const recent = localIsoDate(-RECENT_DAYS);
  for (let page = startPage; ; page++) {
    const data = await get<SetlistPage>('/search/setlists', {
      artistMbid: mbid,
      year: filters.year,
      cityName: filters.city,
      p: String(page),
    });
    const shows = (data?.setlist ?? [])
      .map(parseSetlist)
      .filter((show) => show.date <= today && (show.songCount > 0 || show.date >= recent));
    const nextPage = data && page * data.itemsPerPage < data.total ? page + 1 : null;
    if (shows.length > 0 || nextPage === null || nextPage - startPage >= MAX_EMPTY_PAGES) return { shows, nextPage };
  }
}

export async function getShow(id: string): Promise<Show> {
  const data = await get<RawSetlist>(`/setlist/${encodeURIComponent(id)}`);
  if (!data) throw new UserError("setlist.fm doesn't have that show. It may have been removed.");
  return parseSetlist(data);
}

/** Other artists' setlists from the same venue and date: openers, or the rest of a festival day. */
export async function getOtherPerformers(show: Show): Promise<Show[]> {
  const others: Show[] = [];
  for (let page = 1; page <= 3; page++) {
    const data = await get<SetlistPage>('/search/setlists', {
      venueId: show.venue.id,
      date: flipDate(show.date),
      p: String(page),
    });
    others.push(...(data?.setlist ?? []).map(parseSetlist));
    if (!data || page * data.itemsPerPage >= data.total) break;
  }
  return others.filter((other) => other.artist.mbid !== show.artist.mbid && other.songCount > 0);
}

/** Every past show a setlist.fm user has marked as attended. */
export async function getAttendedShows(username: string): Promise<Show[]> {
  const today = localIsoDate();
  const shows: Show[] = [];
  for (let page = 1; ; page++) {
    const data = await get<SetlistPage>(`/user/${encodeURIComponent(username)}/attended`, { p: String(page) });
    if (!data && page === 1) {
      throw new UserError('setlist.fm has no attended shows under that name. Check the spelling, including capitals.');
    }
    for (const raw of data?.setlist ?? []) {
      // The log is about to ask for each of these, so save the extra requests.
      cache.set(`/setlist/${raw.id}?`, { expires: Date.now() + CACHE_MS, result: Promise.resolve(raw) });
      shows.push(parseSetlist(raw));
    }
    if (!data?.setlist?.length || page * data.itemsPerPage >= data.total) break;
  }
  return shows.filter((show) => show.date <= today);
}

/** Today, or some days from it, as yyyy-MM-dd in the user's time zone. */
export function localIsoDate(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toLocaleDateString('en-CA');
}
