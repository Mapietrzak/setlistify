import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from '../../test/fakeStorage';
import * as log from './showLog';

const night = (id: string, date: string, others: string[] = []) => ({ id, date, others });
const playlist = { id: 'p', url: 'https://open.spotify.com/playlist/p' };

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  log.reloadLog();
});

describe('show log', () => {
  it('keeps nights in date order and survives a reload', () => {
    log.saveNights([night('b', '2026-05-01'), night('a', '2026-01-01')]);
    log.reloadLog();
    expect(log.getLog().nights.map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('updates a night, absorbing an act that was logged separately', () => {
    log.saveNights([night('a', '2026-01-01'), night('opener', '2026-01-01')]);
    log.saveNights([night('a', '2026-01-01', ['opener'])]);
    expect(log.getLog().nights).toEqual([night('a', '2026-01-01', ['opener'])]);
  });

  it('records songs, and can offer skipped ones again', () => {
    log.startYearPlaylist('2026', playlist);
    log.recordSongs('2026', { one: 'uri', two: null });
    log.forgetSkippedSongs('2026');
    expect(log.getLog().playlists['2026']!.songs).toEqual({ one: 'uri' });
    log.forgetYearPlaylist('2026');
    expect(log.getLog().playlists).toEqual({});
  });

  it('keeps changes made in another tab', () => {
    log.saveNights([night('a', '2026-01-01')]);
    const other = { version: 1, nights: [night('a', '2026-01-01'), night('z', '2026-02-01')], playlists: {} };
    localStorage.setItem('setlistify:shows', JSON.stringify(other));
    log.saveNights([night('b', '2026-03-01')]);
    expect(log.getLog().nights).toHaveLength(3);
  });

  it('restores a backup without losing what is already here', () => {
    log.saveNights([night('a', '2026-01-01', ['x'])]);
    log.startYearPlaylist('2026', playlist);
    log.recordSongs('2026', { one: 'old' });
    const backup = log.exportLog();

    log.saveNights([night('a', '2026-01-01', ['x', 'y']), night('b', '2026-02-01')]);
    log.recordSongs('2026', { one: 'new' });
    expect(log.importLog(backup)).toBe(0);
    expect(log.getLog().nights[0]!.others).toEqual(['x', 'y']);
    expect(log.getLog().playlists['2026']!.songs).toEqual({ one: 'new' });

    localStorage.removeItem('setlistify:shows');
    log.reloadLog();
    expect(log.importLog(backup)).toBe(1);
    expect(log.getLog().playlists['2026']!.songs).toEqual({ one: 'old' });
  });

  it('keeps filled-in songs, also through a backup, and removes an added act from its night', () => {
    const artist = { mbid: 'm', name: 'Opener', disambiguation: '' };
    const songs = [{ title: 'One', coverOf: null, sure: false }];
    log.saveNights([night('a', '2026-01-01', ['own-a-m', 'x'])]);
    log.saveFilledSet('own-a-m', { songs, act: { nightId: 'a', artist } });
    const backup = log.exportLog();
    localStorage.removeItem('setlistify:shows');
    log.reloadLog();
    log.importLog(backup);
    expect(log.getLog().sets['own-a-m']).toEqual({ songs, act: { nightId: 'a', artist } });

    log.removeFilledSet('own-a-m');
    expect(log.getLog()).toMatchObject({ sets: {}, nights: [{ others: ['x'] }] });
  });

  it('keeps plans in date order until the show is logged, also through a backup', () => {
    const artist = { mbid: 'm', name: 'Band', disambiguation: '' };
    const plan = (id: string, date: string) => ({ id, date, artist, place: 'Hall', openers: ['o'] });
    log.savePlan(plan('b', '2027-05-01'));
    log.savePlan(plan('a', '2027-01-01'));
    log.savePlan({ ...plan('a', '2027-01-01'), openers: [] });
    expect(log.getLog().plans.map(({ id, openers }) => [id, openers.length])).toEqual([
      ['a', 0],
      ['b', 1],
    ]);
    const backup = log.exportLog();

    log.saveNights([night('a', '2027-01-01')]);
    expect(log.getLog().plans.map(({ id }) => id)).toEqual(['b']);
    log.removePlan('b');
    log.importLog(backup);
    expect(log.getLog().plans).toEqual([plan('b', '2027-05-01')]);
  });

  it('rejects other files and drops unsafe playlist links', () => {
    expect(() => log.importLog('{}')).toThrow("isn't a Setlistify show log");
    const bad = {
      app: 'setlistify-shows',
      version: 1,
      nights: [{ id: 1 }],
      playlists: { 2026: { id: 'p', url: 'javascript:x' } },
    };
    expect(log.importLog(JSON.stringify(bad))).toBe(0);
    expect(log.getLog()).toEqual({ nights: [], playlists: {}, sets: {}, plans: [] });
  });
});
