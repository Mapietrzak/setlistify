import { describe, expect, it, vi } from 'vitest';
import type { Track } from '../spotify/api';
import { matchSong, matchSongs, normalize, scoreTrack } from './match';

function track(title: string, artist = 'Queen', album = 'Album'): Track {
  const id = `${title}|${artist}|${album}`;
  return { id, uri: `spotify:track:${id}`, url: '', title, artists: [artist], artistIds: [artist], album, image: null };
}
const song = (title: string, coverOf: string | null = null) => ({ title, performer: 'Queen', coverOf });

describe('normalize', () => {
  it('ignores case, accents and punctuation but keeps other scripts', () => {
    expect(normalize("Don't Stop  Me (Now)")).toBe('dont stop me now');
    expect(normalize('Hoppípolla')).toBe('hoppipolla');
    expect(normalize('Rock & Roll')).toBe('rock and roll');
    expect(normalize('夜に駆ける')).not.toBe('');
  });
});

describe('scoreTrack', () => {
  const score = (found: string, wanted: string) => scoreTrack(track(found), wanted, 'Queen');

  it('ranks exact, remastered, unknown extras, live and partial titles in that order', () => {
    const scores = [
      score('One', 'One'),
      score('One - Remastered 2011', 'One'),
      score('One (Part 1)', 'One'),
      score('One - Live at Wembley', 'One'),
      score('One More Time', 'One'),
    ];
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(new Set(scores).size).toBe(5);
  });

  it('rejects other songs, other artists and words inside words', () => {
    expect(score('Two', 'One')).toBe(0);
    expect(score('Someone', 'One')).toBe(0);
    expect(scoreTrack(track('One', 'Metallica'), 'One', 'Queen')).toBe(0);
  });

  it('ignores a leading "The" in artist names', () => {
    expect(scoreTrack(track('Help!', 'The Beatles'), 'Help', 'Beatles')).toBe(100);
  });
});

describe('matchSong', () => {
  it('prefers a studio album over a live one with the same title', async () => {
    const search = async () => [track('One', 'Queen', 'Live at Wembley'), track('One', 'Queen', 'Studio')];
    const match = await matchSong(search, song('One'));
    expect(match.track?.album).toBe('Studio');
    expect(match.sure).toBe(true);
    expect(match.options).toHaveLength(2);
  });

  it('stops searching once sure, and keeps going when not', async () => {
    const sure = vi.fn(async () => [track('One')]);
    await matchSong(sure, song('One'));
    expect(sure).toHaveBeenCalledTimes(1);

    const unsure = vi.fn(async () => [track('One - Live')]);
    const match = await matchSong(unsure, song('One'));
    expect(unsure).toHaveBeenCalledTimes(3);
    expect(match).toMatchObject({ sure: false, track: { title: 'One - Live' } });
  });

  it('uses the original version of a cover and offers the performer’s own', async () => {
    const search = async (query: string) => [query.includes('Elvis') ? track('One', 'Elvis') : track('One')];
    const match = await matchSong(search, song('One', 'Elvis'));
    expect(match.options.map((option) => option.artists[0])).toEqual(['Elvis', 'Queen']);
  });

  it('falls back to the performer’s own version of a cover', async () => {
    const match = await matchSong(async () => [track('One')], song('One', 'Elvis'));
    expect(match).toMatchObject({ sure: true, track: { artists: ['Queen'] } });
  });

  it('returns no track when nothing fits', async () => {
    expect(await matchSong(async () => [track('Two')], song('One'))).toEqual({
      track: null,
      sure: false,
      options: [],
    });
  });
});

describe('matchSongs', () => {
  it('reports every song by position without going over the limit', async () => {
    let active = 0;
    let peak = 0;
    const search = async (query: string) => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return [track(query.match(/track:(.+) artist:/)![1]!)];
    };
    const titles = ['A', 'B', 'C', 'D', 'E', 'F'];
    const found: string[] = [];
    const report = (index: number, match: { track: Track | null }) => (found[index] = match.track!.title);
    await matchSongs(
      search,
      titles.map((title) => song(title)),
      report,
      new AbortController().signal,
      2,
    );
    expect(found).toEqual(titles);
    expect(peak).toBe(2);
  });

  it('stops after an error', async () => {
    const search = vi.fn(async () => Promise.reject(new Error('down')));
    const songs = ['A', 'B', 'C', 'D'].map((title) => song(title));
    await expect(matchSongs(search, songs, () => {}, new AbortController().signal, 1)).rejects.toThrow('down');
    expect(search).toHaveBeenCalledTimes(1);
  });
});
