import type { WantedSong } from '../matching/match';
import { normalize, normalizeArtist } from '../matching/match';
import type { Show } from '../setlistfm/parse';
import type { Night } from '../storage/showLog';

export type LoadedShows = ReadonlyMap<string, Show>;

export interface KeyedSong extends WantedSong {
  key: string;
  estimated: boolean;
}

/** Identifies a song however it's written. A cover counts as the original artist's song, whoever plays it. */
export function songKey({ title, performer, coverOf }: WantedSong): string {
  const artist = coverOf ?? performer;
  return `${normalize(title) || title.toLowerCase()}|${normalizeArtist(artist) || artist.toLowerCase()}`;
}

/** The songs an act performed, without tapes. */
export function performedSongs(show: Show): KeyedSong[] {
  return show.sets
    .flatMap((set) => set.songs)
    .filter((song) => !song.tape)
    .map(({ title, coverOf, estimated = false }) => {
      const song = { title, coverOf, performer: show.artist.name };
      return { ...song, key: songKey(song), estimated };
    });
}

/** The night's setlists that have loaded, with the other acts before the main one. */
function showsOf(night: Night, shows: LoadedShows): Show[] {
  return [...night.others, night.id].flatMap((id) => shows.get(id) ?? []);
}

/** Songs that aren't in the playlist yet, by act, in the order the shows happened. Each song appears once. */
export function newSongs(nights: Night[], shows: LoadedShows, handled: Record<string, unknown>) {
  const seen = new Set(Object.keys(handled));
  return nights
    .flatMap((night) => showsOf(night, shows))
    .map((show) => ({
      show,
      songs: performedSongs(show).filter(({ key }) => !seen.has(key) && seen.add(key)),
    }))
    .filter(({ songs }) => songs.length > 0);
}

export interface Tally {
  key: string;
  name: string;
  detail: string;
  count: number;
  /** How many of those are only a guess. */
  estimated: number;
}

export interface Recap {
  nights: number;
  artists: number;
  venues: number;
  /** Different songs. */
  songs: number;
  /** Songs that are only a guess, never confirmed at any show. */
  estimatedSongs: number;
  /** Songs heard on more than one night, most first. */
  repeats: Tally[];
  /** Artists seen on more than one night, most first. */
  repeatArtists: Tally[];
}

export function recapOf(nights: Night[], shows: LoadedShows): Recap {
  const artists = new Map<string, Tally>();
  const songs = new Map<string, Tally>();
  const venues = new Set<string>();

  for (const night of nights) {
    // Counted once a night, so a reprise or a second set doesn't look like a second show.
    const tonight = new Set<string>();
    const count = (tallies: Map<string, Tally>, key: string, name: string, detail: string, guess = false) => {
      if (tonight.has(key)) return;
      tonight.add(key);
      const tally = tallies.get(key);
      if (tally) {
        tally.count++;
        tally.estimated += Number(guess);
      } else tallies.set(key, { key, name, detail, count: 1, estimated: Number(guess) });
    };
    for (const show of showsOf(night, shows)) {
      venues.add(show.venue.id);
      count(artists, `artist:${show.artist.mbid}`, show.artist.name, '');
      for (const song of performedSongs(show)) {
        count(songs, song.key, song.title, song.coverOf ?? song.performer, song.estimated);
      }
    }
  }

  const repeated = (tallies: Map<string, Tally>) =>
    [...tallies.values()].filter(({ count }) => count > 1).sort((a, b) => b.count - a.count);
  return {
    nights: nights.length,
    artists: artists.size,
    venues: venues.size,
    songs: songs.size,
    estimatedSongs: [...songs.values()].filter(({ count, estimated }) => count === estimated).length,
    repeats: repeated(songs),
    repeatArtists: repeated(artists),
  };
}

/** Turn separate setlists into nights: same day and venue is one night, led by the longest set. */
export function groupIntoNights(shows: Show[]): Night[] {
  const groups = new Map<string, Show[]>();
  for (const show of shows) {
    const key = `${show.date}|${show.venue.id}`;
    groups.set(key, [...(groups.get(key) ?? []), show]);
  }
  return [...groups.values()].map((group) => {
    const [main, ...others] = group.sort((a, b) => b.songCount - a.songCount);
    return { id: main!.id, date: main!.date, others: others.map((show) => show.id) };
  });
}
