import { normalize, normalizeArtist } from '../matching/match';
import type { Genres } from '../musicbrainz/genres';
import type { LibrarySong } from '../spotify/library';

/** The most songs one Spotify playlist can hold. */
export const MAX_PLAYLIST_SONGS = 10_000;

/**
 * Leave out songs that already appeared: the same recording, or the same title by the same artist.
 * Live versions and remixes say so in their titles, so they count as different songs.
 */
export function withoutDuplicates(songs: LibrarySong[]): LibrarySong[] {
  const seen = new Set<string>();
  return songs.filter(({ uri, isrc, title, artists }) => {
    const name = `${normalize(title) || title}|${normalizeArtist(artists[0] ?? '') || artists[0]}`;
    const keys = [uri, isrc && `isrc:${isrc.toUpperCase()}`, name].filter((key) => key !== null);
    const repeated = keys.some((key) => seen.has(key));
    for (const key of keys) seen.add(key);
    return !repeated;
  });
}

export type SplitMethod = 'artist' | 'genre' | 'decade' | 'added' | 'size';

export interface SongGroup {
  id: string;
  name: string;
  songs: LibrarySong[];
}

interface SplitOptions {
  method: SplitMethod;
  /** For artists and genres, how many songs one needs to get its own group. For size, how many songs go in each. */
  amount: number;
  /** What adding a song is called here. */
  addedWord?: 'Added' | 'Liked';
  /** Needed to split by genre. */
  genres?: Genres;
}

const OTHER = 'other';
const NO_GENRE = 'no-genre';

/** Sort songs into groups. Every song ends up in exactly one, in its original order. */
export function splitSongs(
  songs: LibrarySong[],
  { method, amount, addedWord = 'Added', genres }: SplitOptions,
): SongGroup[] {
  if (method === 'size') {
    const size = Math.max(1, Math.floor(amount) || 1);
    return Array.from({ length: Math.ceil(songs.length / size) }, (_, index) => ({
      id: `part-${index + 1}`,
      name: `Part ${index + 1}`,
      songs: songs.slice(index * size, (index + 1) * size),
    }));
  }

  const groups = new Map<string, SongGroup>();
  const add = (id: string, name: string, song: LibrarySong) => {
    const group = groups.get(id);
    if (group) group.songs.push(song);
    else groups.set(id, { id, name, songs: [song] });
  };
  for (const song of songs) {
    if (method === 'artist') {
      const artist = song.artists[0];
      if (artist) add(`artist-${normalizeArtist(artist) || artist}`, artist, song);
      else add(OTHER, 'Everything else', song);
    } else if (method === 'genre') {
      const genre = genres?.get(song.artistId ?? '');
      add(genre ? `genre-${genre}` : NO_GENRE, genre ?? 'Unknown genre', song);
    } else {
      const year = (method === 'decade' ? song.released : song.addedAt).slice(0, 4);
      // Spotify gives unknown dates as the year 0000, and very old playlists as 1970.
      if (!/^[12]\d{3}$/.test(year) || (method === 'added' && year < '2006')) add(OTHER, 'No date', song);
      else if (method === 'decade') add(year.slice(0, 3), `${year.slice(0, 3)}0s`, song);
      else add(year, `${addedWord} in ${year}`, song);
    }
  }

  const other = groups.get(OTHER);
  const noGenre = groups.get(NO_GENRE);
  const named = [...groups.values()].filter((group) => group !== other && group !== noGenre);
  if (method === 'decade' || method === 'added') {
    return [...named.sort((a, b) => a.id.localeCompare(b.id)), ...(other ? [other] : [])];
  }

  const big = named.filter((group) => group.songs.length >= amount);
  const grouped = new Set(big.flatMap((group) => group.songs));
  for (const song of noGenre?.songs ?? []) grouped.add(song);
  const rest = songs.filter((song) => !grouped.has(song));
  big.sort((a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name));
  if (rest.length > 0) big.push({ id: OTHER, name: 'Everything else', songs: rest });
  return noGenre ? [...big, noGenre] : big;
}

/** Move one song to the end of another group. */
export function moveSong<G extends SongGroup>(groups: G[], from: string, index: number, to: string): G[] {
  const song = groups.find((group) => group.id === from)?.songs[index];
  if (!song || from === to) return groups;
  return groups.map((group) => {
    if (group.id === from) return { ...group, songs: group.songs.filter((_, at) => at !== index) };
    if (group.id === to) return { ...group, songs: [...group.songs, song] };
    return group;
  });
}

/** Move all of one group's songs to the end of another, leaving one group. */
export function mergeGroups<G extends SongGroup>(groups: G[], from: string, to: string): G[] {
  const moved = groups.find((group) => group.id === from);
  if (!moved || from === to) return groups;
  return groups
    .filter((group) => group !== moved)
    .map((group) => (group.id === to ? { ...group, songs: [...group.songs, ...moved.songs] } : group));
}
