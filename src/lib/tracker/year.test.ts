import { describe, expect, it } from 'vitest';
import type { Show, Song } from '../setlistfm/parse';
import { groupIntoNights, newSongs, recapOf } from './year';

const song = (title: string, coverOf: string | null = null, tape = false): Song => ({ title, coverOf, tape });
function show(id: string, date: string, artist: string, songs: Song[], venue = 'v'): Show {
  return {
    id,
    url: '',
    date,
    artist: { mbid: artist, name: artist, disambiguation: '' },
    venue: { id: venue, name: venue, city: '', country: '' },
    tour: '',
    sets: [{ name: '', encore: 0, songs }],
    songCount: songs.filter(({ tape }) => !tape).length,
  };
}
const shows = [
  show('1', '2026-01-01', 'Queen', [song('Intro', null, true), song('One'), song('Two'), song('One')]),
  show('1b', '2026-01-01', 'Opener', [song('Hi'), song('ONE!', 'Queen')]),
  show('2', '2026-02-01', 'Queen', [song('Two'), song('Three')], 'w'),
];
const loaded = new Map(shows.map((item) => [item.id, item]));
const nights = [
  { id: '1', date: '2026-01-01', others: ['1b'] },
  { id: '2', date: '2026-02-01', others: [] },
];
const titles = (handled = {}) => newSongs(nights, loaded, handled).map(({ songs }) => songs.map(({ title }) => title));

describe('newSongs', () => {
  it('lists each song once, in show order, with openers first and no tapes', () => {
    expect(titles()).toEqual([['Hi', 'ONE!'], ['Two'], ['Three']]);
  });

  it('leaves out songs already added or skipped', () => {
    expect(titles({ 'hi|opener': 'uri', 'one|queen': null, 'two|queen': 'uri' })).toEqual([['Three']]);
  });

  it('skips shows that have not loaded', () => {
    expect(newSongs(nights, new Map(), {})).toEqual([]);
  });
});

describe('recapOf', () => {
  it('counts nights, not repeats within a night', () => {
    const recap = recapOf(nights, loaded);
    expect(recap).toMatchObject({ nights: 2, artists: 2, venues: 2, songs: 4 });
    expect(recap.repeats.map(({ name, count }) => [name, count])).toEqual([['Two', 2]]);
    expect(recap.repeatArtists.map(({ name, count }) => [name, count])).toEqual([['Queen', 2]]);
  });
});

it('tells guesses apart from confirmed songs', () => {
  const guessed = show('2', '2026-02-01', 'Queen', [
    { ...song('Two'), estimated: true },
    { ...song('Four'), estimated: true },
  ]);
  const recap = recapOf(nights, new Map(loaded).set('2', guessed));
  expect(recap).toMatchObject({ songs: 4, estimatedSongs: 1 });
  expect(recap.repeats).toMatchObject([{ name: 'Two', count: 2, estimated: 1 }]);
});

describe('groupIntoNights', () => {
  it('joins acts from the same day and venue under the longest set', () => {
    expect(groupIntoNights([shows[1]!, shows[2]!, shows[0]!])).toEqual(nights);
  });
});
