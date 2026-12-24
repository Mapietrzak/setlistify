import { NOT_THE_ORIGINAL, normalizeArtist, scoreTrack, splitTitle } from '../matching/match';
import { songKey } from '../tracker/year';
import type { Release } from './api';
import { getReleases, getReleaseSongs, searchTracks } from './api';

const MAX_RELEASES = 6;
/** Songs to try when working out which artist on Spotify is the right one. */
const MAX_TRIES = 3;
const EXACT_ENOUGH = 80;
/** New editions of old albums, whose songs aren't new. */
const REISSUE = /\b(remaster(ed)?|deluxe|anniversary|expanded|edition|version|live (at|from|in)|karaoke|remix(es)?)\b/i;

export interface NewSong {
  key: string;
  title: string;
  release: string;
}

/**
 * Songs an artist has released after a date, albums first.
 * `known` are songs of theirs, which tell them apart from other artists with the same name.
 */
export async function findNewSongs(artist: string, known: string[], after: string, today: string): Promise<NewSong[]> {
  const artistId = await findArtistId(artist, known);
  if (!artistId) return [];
  const [albums, singles] = await Promise.all([getReleases(artistId, 'album'), getReleases(artistId, 'single')]);
  const isNew = ({ name, date }: Release) =>
    date > after && date <= today && !REISSUE.test(name) && !NOT_THE_ORIGINAL.test(splitTitle(name).extra);
  const newestFirst = (a: Release, b: Release) => b.date.localeCompare(a.date);
  // Albums go first, so a song that was a single beforehand is listed with its album.
  const releases = [albums, singles].flatMap((list) => list.filter(isNew).toSorted(newestFirst)).slice(0, MAX_RELEASES);

  const found = new Map<string, NewSong>();
  const tracks = await Promise.all(releases.map(({ id }) => getReleaseSongs(id)));
  tracks.forEach((songs, index) => {
    for (const { title, artistIds } of songs) {
      const { base, extra } = splitTitle(title);
      if (!artistIds.includes(artistId) || NOT_THE_ORIGINAL.test(extra)) continue;
      const key = songKey({ title: base, performer: artist, coverOf: null });
      if (!found.has(key)) found.set(key, { key, title: base, release: releases[index]!.name });
    }
  });
  return [...found.values()];
}

async function findArtistId(artist: string, known: string[]): Promise<string | null> {
  const wanted = normalizeArtist(artist);
  for (const title of known.slice(0, MAX_TRIES)) {
    const tracks = await searchTracks(`track:${title} artist:${artist}`);
    const track = tracks.find((item) => scoreTrack(item, title, artist) >= EXACT_ENOUGH);
    const index = track?.artists.findIndex((name) => normalizeArtist(name) === wanted) ?? -1;
    if (track && index >= 0) return track.artistIds[index] ?? null;
  }
  return null;
}
