import { describe, expect, it } from 'vitest';
import type { Show } from '../setlistfm/parse';
import { estimateSetlist, forecastSetlist } from './estimate';

function show(date: string, titles: string[], tour = 'Tour'): Show {
  return {
    id: date + tour,
    url: '',
    date,
    artist: { mbid: 'a', name: 'Band', disambiguation: '' },
    venue: { id: 'v', name: '', city: '', country: '' },
    tour,
    sets: [{ name: '', encore: 0, songs: titles.map((title) => ({ title, coverOf: null, tape: false })) }],
    songCount: titles.length,
  };
}
const target = { id: 't', date: '2026-10-14', tour: 'Tour' };

describe('estimateSetlist', () => {
  it('keeps playing order and marks songs played at half the shows or more as likely', () => {
    const { songs } = estimateSetlist(target, [
      show('2026-10-13', ['A', 'B', 'C', 'Z']),
      show('2026-10-16', ['A', 'X', 'C', 'Z']),
      show('2026-10-11', ['A', 'B', 'C', 'Z']),
    ]);
    expect(songs.filter(({ likely }) => likely).map(({ title }) => title)).toEqual(['A', 'B', 'C', 'Z']);
    expect(songs.find(({ title }) => title === 'X')).toMatchObject({ playedAt: 1, likely: false });
  });

  it('prefers the same tour, and ignores partial setlists, distant shows and the show itself', () => {
    const { basis } = estimateSetlist(target, [
      show('2026-10-13', ['A', 'B', 'C', 'D']),
      show('2026-10-12', ['A', 'B', 'C', 'D']),
      show('2026-10-15', ['A']),
      show('2026-10-14', ['R', 'S', 'T', 'U'], 'Radio'),
      show('2026-01-01', ['A', 'B', 'C', 'D']),
      { ...show('2026-10-14', ['A', 'B', 'C', 'D']), id: 't' },
    ]);
    expect(basis.map(({ date }) => date)).toEqual(['2026-10-12', '2026-10-13']);
  });

  it('uses at most the eight closest shows', () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      show(`2026-10-${index + 1}`.replace(/-(\d)$/, '-0$1'), ['A']),
    );
    const { basis } = estimateSetlist(target, many);
    expect(basis.map(({ date }) => date.slice(-2))).toEqual(['05', '06', '07', '08', '09', '10', '11', '12']);
  });

  it('forecasts from the latest shows, however long ago they were', () => {
    const shows = ['2020-03-03', '2020-03-02', '2020-03-01'].map((date) => show(date, ['A', 'B']));
    expect(forecastSetlist(shows).songs).toHaveLength(2);
    expect(forecastSetlist([])).toEqual({ basis: [], songs: [] });
  });

  it('has nothing to say without nearby shows', () => {
    expect(estimateSetlist(target, [])).toEqual({ basis: [], songs: [] });
  });
});
