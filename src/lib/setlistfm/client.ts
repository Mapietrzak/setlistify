import { UserError } from '../errors';
import { getSettings } from '../storage/settings';
import type { Artist, RawArtist, RawSetlist, Show } from './parse';
import { flipDate, parseArtist, parseSetlist } from './parse';
import { requestSetlistfm } from './request';

const CACHE_MS = 10 * 60_000;
/** Pages to look through for past shows before asking the user to load more. */
const MAX_EMPTY_PAGES = 3;
/** Pages to look through for shows around a date. */
const MAX_NEARBY_PAGES = 8;
/** Enough shows on each side of a date to estimate a setlist from. */
const NEARBY_SHOWS = 8;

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

/** An artist's past shows, newest first. Some have no songs listed. */
export async function getShows(mbid: string, filters: ShowFilters, startPage = 1): Promise<ShowPage> {
  const today = localIsoDate();
  for (let page = startPage; ; page++) {
    const data = await get<SetlistPage>('/search/setlists', {
      artistMbid: mbid,
      year: filters.year,
      cityName: filters.city,
      p: String(page),
    });
    const shows = (data?.setlist ?? []).map(parseSetlist).filter((show) => show.date <= today);
    const nextPage = data && page * data.itemsPerPage < data.total ? page + 1 : null;
    if (shows.length > 0 || nextPage === null || nextPage - startPage >= MAX_EMPTY_PAGES) return { shows, nextPage };
  }
}

export async function getShow(id: string): Promise<Show> {
  const data = await get<RawSetlist>(`/setlist/${encodeURIComponent(id)}`);
  if (!data) throw new UserError("setlist.fm doesn't have that show. It may have been removed.");
  return parseSetlist(data);
}

/** An artist's shows with songs listed, from before and after a date. */
export async function getNearbyShows(mbid: string, date: string): Promise<Show[]> {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const shows: Show[] = [];
  // Newest first, so everything after the date has been read by the time there are enough from before it.
  async function read(ofYear: number) {
    for (let page = 1; page <= MAX_NEARBY_PAGES; page++) {
      const data = await get<SetlistPage>('/search/setlists', {
        artistMbid: mbid,
        year: String(ofYear),
        cityName: '',
        p: String(page),
      });
      shows.push(...(data?.setlist ?? []).map(parseSetlist).filter((show) => show.songCount > 0));
      const before = shows.filter((show) => show.date < date).length;
      if (!data || page * data.itemsPerPage >= data.total || before >= NEARBY_SHOWS) return;
    }
  }
  await read(year);
  if (shows.length < NEARBY_SHOWS && month <= 3) await read(year - 1);
  if (shows.length < NEARBY_SHOWS && month >= 10 && String(year + 1) <= localIsoDate().slice(0, 4))
    await read(year + 1);
  return shows;
}

/** An artist's latest shows with songs listed, newest first, and any upcoming ones setlist.fm will tell us about. */
export async function getRecentShows(mbid: string): Promise<{ past: Show[]; upcoming: Show[] }> {
  const today = localIsoDate();
  const shows: Show[] = [];
  const past = () => shows.filter((show) => show.songCount > 0 && show.date <= today);
  for (let page = 1; page <= MAX_NEARBY_PAGES && past().length < NEARBY_SHOWS; page++) {
    const data = await get<SetlistPage>(`/artist/${encodeURIComponent(mbid)}/setlists`, { p: String(page) });
    shows.push(...(data?.setlist ?? []).map(parseSetlist));
    if (!data || page * data.itemsPerPage >= data.total) break;
  }
  // Searches only look about two days ahead. Later shows can still be fetched by ID.
  return { past: past(), upcoming: shows.filter((show) => show.songCount === 0 && show.date >= today).reverse() };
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
  return others.filter((other) => other.artist.mbid !== show.artist.mbid);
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

/** Today as yyyy-MM-dd in the user's time zone. */
export function localIsoDate(): string {
  return new Date().toLocaleDateString('en-CA');
}
