import { UserError } from '../errors';
import type { Artist } from '../setlistfm/parse';

/**
 * The shows the user went to. Only IDs, dates, playlist records and songs the user filled in are kept.
 * Setlists are fetched again when needed, since setlist.fm only allows short caching.
 */

export interface Night {
  /** The setlist.fm ID of the main act's setlist. */
  id: string;
  /** yyyy-MM-dd */
  date: string;
  /** Setlist IDs of the other acts the user saw. */
  others: string[];
}

export interface YearPlaylist {
  id: string;
  url: string;
  /** Every song already dealt with, by song key. Null means it was skipped. */
  songs: Record<string, string | null>;
}

/** Songs the user filled in because setlist.fm doesn't have them. */
export interface FilledSet {
  songs: FilledSong[];
  /** Set when setlist.fm doesn't list the act that night at all. */
  act?: { nightId: string; artist: Artist };
}

export interface FilledSong {
  title: string;
  coverOf: string | null;
  /** True if the user remembers it, false if it's a guess from nearby shows. */
  sure: boolean;
}

/** A show the user is going to. */
export interface Plan {
  /** The setlist.fm ID, or one starting with "plan-" if the user typed the details in. */
  id: string;
  /** yyyy-MM-dd */
  date: string;
  artist: Artist;
  /** Such as "Gas South Arena, Duluth". */
  place: string;
  /** MusicBrainz IDs of the openers. */
  openers: string[];
}

export interface ShowLog {
  /** Oldest first. */
  nights: Night[];
  playlists: Record<string, YearPlaylist>;
  /** By setlist ID. */
  sets: Record<string, FilledSet>;
  /** Soonest first. */
  plans: Plan[];
}

const STORAGE_KEY = 'setlistify:shows';
const EMPTY: ShowLog = { nights: [], playlists: {}, sets: {}, plans: [] };

let current: ShowLog | undefined;
const listeners = new Set<() => void>();

export function getLog(): ShowLog {
  return (current ??= read());
}

export function reloadLog(): void {
  current = read();
  for (const listener of listeners) listener();
}

export function subscribeToLog(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) reloadLog();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Add nights, or replace ones already logged. */
export function saveNights(nights: Night[]): void {
  const ids = loggedIds(nights);
  update((log) => ({
    ...log,
    nights: nights.reduce(withNight, log.nights),
    plans: log.plans.filter((plan) => !ids.has(plan.id)),
  }));
}

/** Add a plan, or replace the one with the same ID. */
export function savePlan(plan: Plan): void {
  update((log) => ({ ...log, plans: withPlan(log.plans, plan) }));
}

export function removePlan(id: string): void {
  update((log) => ({ ...log, plans: log.plans.filter((plan) => plan.id !== id) }));
}

export function removeNight(id: string): void {
  update((log) => ({ ...log, nights: log.nights.filter((night) => night.id !== id) }));
}

export function saveFilledSet(id: string, set: FilledSet): void {
  update((log) => ({ ...log, sets: { ...log.sets, [id]: set } }));
}

/** Go back to whatever setlist.fm has. An act the user added themselves disappears. */
export function removeFilledSet(id: string): void {
  update((log) => {
    const { [id]: removed, ...sets } = log.sets;
    if (!removed?.act) return { ...log, sets };
    const nights = log.nights.map((night) => ({ ...night, others: night.others.filter((other) => other !== id) }));
    return { ...log, sets, nights };
  });
}

export function startYearPlaylist(year: string, playlist: { id: string; url: string }): void {
  const { id, url } = playlist;
  update((log) => ({ ...log, playlists: { ...log.playlists, [year]: { id, url, songs: {} } } }));
}

/** Remember which songs have been added or skipped, so they aren't offered again. */
export function recordSongs(year: string, songs: Record<string, string | null>): void {
  changePlaylist(year, (playlist) => ({ ...playlist, songs: { ...playlist.songs, ...songs } }));
}

export function forgetSkippedSongs(year: string): void {
  changePlaylist(year, (playlist) => ({
    ...playlist,
    songs: Object.fromEntries(Object.entries(playlist.songs).filter(([, uri]) => uri !== null)),
  }));
}

/** Forget a year's playlist so a new one can be made. The one on Spotify isn't touched. */
export function forgetYearPlaylist(year: string): void {
  update((log) => {
    const { [year]: _forgotten, ...playlists } = log.playlists;
    return { ...log, playlists };
  });
}

export function exportLog(): string {
  return JSON.stringify({ app: 'setlistify-shows', version: 1, ...getLog() }, null, 2);
}

/** Merge a backup into the log. Returns how many nights were new. Nothing already here is lost. */
export function importLog(text: string): number {
  const data = parseJson(text);
  if (!isRecord(data) || data.app !== 'setlistify-shows' || data.version !== 1) {
    throw new UserError("That file isn't a Setlistify show log.");
  }
  const backup = clean(data);
  const before = getLog().nights.length;
  update((log) => {
    const known = loggedIds(log.nights);
    const playlists = { ...backup.playlists, ...log.playlists };
    for (const [year, saved] of Object.entries(backup.playlists)) {
      const mine = log.playlists[year];
      if (mine?.id === saved.id) playlists[year] = { ...mine, songs: { ...saved.songs, ...mine.songs } };
    }
    return {
      sets: { ...backup.sets, ...log.sets },
      plans: backup.plans
        .filter(({ id }) => !known.has(id) && !log.plans.some((plan) => plan.id === id))
        .reduce(withPlan, log.plans),
      nights: backup.nights.filter((night) => !known.has(night.id)).reduce(withNight, log.nights),
      playlists,
    };
  });
  return getLog().nights.length - before;
}

/** The IDs of every logged setlist, main acts and others. */
export function loggedIds(nights: Night[]): Set<string> {
  return new Set(nights.flatMap((night) => [night.id, ...night.others]));
}

function withNight(nights: Night[], added: Night): Night[] {
  // Someone logged on their own earlier may turn out to be another act of this night.
  const rest = nights.filter((night) => night.id !== added.id && !added.others.includes(night.id));
  return [...rest, added].sort((a, b) => a.date.localeCompare(b.date));
}

function withPlan(plans: Plan[], added: Plan): Plan[] {
  return [...plans.filter(({ id }) => id !== added.id), added].sort((a, b) => a.date.localeCompare(b.date));
}

function changePlaylist(year: string, change: (playlist: YearPlaylist) => YearPlaylist): void {
  update((log) => {
    const playlist = log.playlists[year];
    return playlist ? { ...log, playlists: { ...log.playlists, [year]: change(playlist) } } : log;
  });
}

function update(change: (log: ShowLog) => ShowLog): void {
  // Start from storage, in case another tab changed something.
  const next = change(read());
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, ...next }));
  } catch {
    throw new UserError("Your browser wouldn't save that. Its storage may be full or turned off.");
  }
  current = next;
  for (const listener of listeners) listener();
}

function read(): ShowLog {
  const data = parseJson(localStorage.getItem(STORAGE_KEY) ?? '');
  return isRecord(data) ? clean(data) : EMPTY;
}

/** Keep only what has the right shape. */
function clean(data: Record<string, unknown>): ShowLog {
  const nights = (Array.isArray(data.nights) ? data.nights : []).flatMap((night: unknown): Night[] => {
    if (!isRecord(night) || typeof night.id !== 'string' || !isDate(night.date)) return [];
    const others = Array.isArray(night.others) ? night.others.filter((id) => typeof id === 'string') : [];
    return [{ id: night.id, date: night.date, others }];
  });
  const playlists = Object.entries(isRecord(data.playlists) ? data.playlists : {}).flatMap(([year, playlist]) => {
    if (!/^\d{4}$/.test(year) || !isRecord(playlist)) return [];
    const { id, url, songs } = playlist;
    // The address becomes a link, so a backup file mustn't be able to point it anywhere else.
    if (typeof id !== 'string' || typeof url !== 'string' || !url.startsWith('https://open.spotify.com/')) return [];
    const kept = Object.entries(isRecord(songs) ? songs : {}).filter(
      (entry): entry is [string, string | null] => entry[1] === null || typeof entry[1] === 'string',
    );
    return [[year, { id, url, songs: Object.fromEntries(kept) }] as const];
  });
  const sets = Object.entries(isRecord(data.sets) ? data.sets : {}).flatMap(([id, set]) => {
    if (!isRecord(set) || !Array.isArray(set.songs)) return [];
    const songs = set.songs.flatMap((song: unknown): FilledSong[] => {
      if (!isRecord(song) || typeof song.title !== 'string' || !song.title) return [];
      const coverOf = typeof song.coverOf === 'string' ? song.coverOf : null;
      return [{ title: song.title, coverOf, sure: song.sure === true }];
    });
    return [[id, { songs, ...cleanAct(set.act) }] as const];
  });
  return {
    nights: nights.reduce(withNight, []),
    playlists: Object.fromEntries(playlists),
    sets: Object.fromEntries(sets),
    plans: (Array.isArray(data.plans) ? data.plans : []).flatMap(cleanPlan).reduce(withPlan, []),
  };
}

function cleanAct(act: unknown): Pick<FilledSet, 'act'> {
  if (!isRecord(act) || typeof act.nightId !== 'string') return {};
  const artist = cleanArtist(act.artist);
  return artist ? { act: { nightId: act.nightId, artist } } : {};
}

function cleanPlan(plan: unknown): Plan[] {
  if (!isRecord(plan) || typeof plan.id !== 'string' || !isDate(plan.date)) return [];
  const artist = cleanArtist(plan.artist);
  if (!artist) return [];
  const openers = Array.isArray(plan.openers) ? plan.openers.filter((id) => typeof id === 'string') : [];
  return [{ id: plan.id, date: plan.date, artist, place: String(plan.place ?? ''), openers }];
}

function cleanArtist(artist: unknown): Artist | null {
  if (!isRecord(artist) || typeof artist.mbid !== 'string' || typeof artist.name !== 'string') return null;
  return { mbid: artist.mbid, name: artist.name, disambiguation: String(artist.disambiguation ?? '') };
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
