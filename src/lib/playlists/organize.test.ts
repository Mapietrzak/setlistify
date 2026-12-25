import { describe, expect, it } from 'vitest';
import type { LibrarySong } from '../spotify/library';
import { mergeGroups, moveSong, splitSongs, withoutDuplicates } from './organize';

const song = (title: string, artist: string, extra: Partial<LibrarySong> = {}): LibrarySong => ({
  uri: `${title}|${artist}|${extra.isrc ?? ''}${extra.released ?? ''}`,
  title,
  artists: [artist],
  artistId: artist,
  isrc: null,
  released: '',
  addedAt: '',
  ...extra,
});
const summary = (groups: { name: string; songs: LibrarySong[] }[]) =>
  groups.map(({ name, songs }) => [name, songs.map(({ title }) => title).join('')]);

describe('withoutDuplicates', () => {
  it('spots the same recording and the same title, but keeps live versions and other artists', () => {
    const kept = withoutDuplicates([
      song('One', 'Queen', { isrc: 'x1' }),
      song('One (Different Name)', 'Queen', { isrc: 'X1' }),
      song('one!', 'queen', { isrc: 'x2' }),
      song('One - Live', 'Queen'),
      song('One', 'U2'),
    ]);
    expect(kept.map(({ title, artists }) => title + artists[0])).toEqual(['OneQueen', 'One - LiveQueen', 'OneU2']);
  });
});

describe('splitSongs', () => {
  const songs = [
    song('a', 'Queen', { released: '1975-11-21', addedAt: '2020-01-01T00:00:00Z' }),
    song('b', 'Wisp', { released: '2024', addedAt: '1970-01-01T00:00:00Z' }),
    song('c', 'Queen', { released: '1980', addedAt: '2019-05-05T00:00:00Z' }),
    song('d', 'Björk', { released: '0000', addedAt: '2020-02-02T00:00:00Z' }),
  ];

  it('gives artists with enough songs their own group, biggest first', () => {
    expect(summary(splitSongs(songs, { method: 'artist', amount: 2 }))).toEqual([
      ['Queen', 'ac'],
      ['Everything else', 'bd'],
    ]);
    expect(splitSongs(songs, { method: 'artist', amount: 1 })).toHaveLength(3);
  });

  it('groups by decade and by year added, oldest first, with missing dates last', () => {
    expect(summary(splitSongs(songs, { method: 'decade', amount: 0 }))).toEqual([
      ['1970s', 'a'],
      ['1980s', 'c'],
      ['2020s', 'b'],
      ['No date', 'd'],
    ]);
    expect(summary(splitSongs(songs, { method: 'added', amount: 0 }))).toEqual([
      ['Added in 2019', 'c'],
      ['Added in 2020', 'ad'],
      ['No date', 'b'],
    ]);
  });

  it('cuts into equal parts and never loops on a bad size', () => {
    expect(summary(splitSongs(songs, { method: 'size', amount: 3 }))).toEqual([
      ['Part 1', 'abc'],
      ['Part 2', 'd'],
    ]);
    expect(splitSongs(songs, { method: 'size', amount: 0 })).toHaveLength(4);
  });

  it('groups by genre, keeping rare and unknown ones apart', () => {
    const genres = new Map([
      ['Queen', 'Rock'],
      ['Wisp', 'Indie'],
      ['Björk', null],
    ]);
    expect(summary(splitSongs(songs, { method: 'genre', amount: 2, genres }))).toEqual([
      ['Rock', 'ac'],
      ['Everything else', 'b'],
      ['Unknown genre', 'd'],
    ]);
  });

  it('merges two groups', () => {
    const groups = splitSongs(songs, { method: 'size', amount: 2 });
    expect(summary(mergeGroups(groups, 'part-2', 'part-1'))).toEqual([['Part 1', 'abcd']]);
    expect(mergeGroups(groups, 'part-1', 'part-1')).toBe(groups);
  });

  it('moves one song without losing any', () => {
    const groups = moveSong(splitSongs(songs, { method: 'size', amount: 3 }), 'part-1', 1, 'part-2');
    expect(summary(groups)).toEqual([
      ['Part 1', 'ac'],
      ['Part 2', 'db'],
    ]);
  });
});
