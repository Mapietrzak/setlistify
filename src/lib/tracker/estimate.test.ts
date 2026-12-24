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
    expect(forecastSetlist([]).songs).toEqual([]);
  });

  const lastTour = ['2026-09-05', '2026-09-04', '2026-09-03', '2026-09-02'].map((date) =>
    show(date, ['A', 'B', 'C', 'D'], 'Old Tour'),
  );

  it('trusts a tour that has only just started over the last one', () => {
    const opening = show('2026-10-01', ['New', 'A', 'B', 'Newer'], 'New Tour');
    const forecast = forecastSetlist([opening, ...lastTour]);
    expect(forecast.basis).toEqual([opening]);
    expect(forecast.songs.map(({ title, likely }) => [title, likely])).toEqual([
      ['New', true],
      ['A', true],
      ['B', true],
      ['Newer', true],
    ]);
    expect(forecast.earlier.map(({ title }) => title)).toEqual(['C', 'D']);
    expect(forecast).toMatchObject({ justStarted: 'New Tour', unknownTour: null });
  });

  it('says so when a tour has no full setlist yet', () => {
    expect(forecastSetlist(lastTour, 'New Tour')).toMatchObject({ unknownTour: 'New Tour', earlier: [] });
    const partial = forecastSetlist([show('2026-10-01', ['New'], 'New Tour'), ...lastTour]);
    expect(partial.basis).toHaveLength(4);
    expect(partial.unknownTour).toBe('New Tour');
  });

  it("uses the tour the user's show is on, not a one-off since", () => {
    const forecast = forecastSetlist([show('2026-09-20', ['X', 'Y', 'Z'], 'Festivals'), ...lastTour], 'old tour');
    expect(forecast.basis).toHaveLength(4);
    expect(forecast).toMatchObject({ unknownTour: null, justStarted: null });
  });

  it('claims nothing when tours are not tagged', () => {
    const untagged = lastTour.map((item) => ({ ...item, tour: '' }));
    expect(forecastSetlist(untagged, 'New Tour').unknownTour).toBeNull();
    expect(forecastSetlist([show('2026-10-01', ['New', 'A', 'B'], ''), ...lastTour])).toMatchObject({
      justStarted: null,
      unknownTour: null,
    });
  });

  it('has nothing to say without nearby shows', () => {
    expect(estimateSetlist(target, [])).toEqual({ basis: [], songs: [] });
  });
});
