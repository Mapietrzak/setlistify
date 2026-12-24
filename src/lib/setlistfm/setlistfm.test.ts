import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from '../../test/fakeStorage';
import { reloadSettings, updateSettings } from '../storage/settings';
import { getOtherPerformers, getShows, searchArtists } from './client';
import type { RawSetlist } from './parse';
import { parseSetlist } from './parse';
import { requestSetlistfm } from './request';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('sessionStorage', fakeStorage());
  reloadSettings();
  updateSettings({ setlistfmKey: 'k' });
});

let nextArtist = 0;
/** A unique artist per test, so cached answers don't leak between tests. */
const newArtist = () => `artist-${nextArtist++}`;

function raw(overrides: Partial<RawSetlist> = {}): RawSetlist {
  return {
    id: '1',
    url: 'https://www.setlist.fm/x',
    eventDate: '19-10-2023',
    artist: { mbid: 'main', name: 'Main Act' },
    venue: { id: 'v', name: '3Arena', city: { name: 'Dublin', country: { name: 'Ireland' } } },
    sets: { set: [{ song: [{ name: 'Song' }] }] },
    ...overrides,
  };
}

const page = (setlist: RawSetlist[], total: number) => Response.json({ setlist, total, itemsPerPage: 20 });

describe('parseSetlist', () => {
  it('keeps sets, encores, covers and tapes, and drops unnamed songs', () => {
    const show = parseSetlist(
      raw({
        sets: {
          set: [
            { song: [{ name: 'Intro', tape: true }, { name: 'One' }, { name: '' }, {}] },
            { name: 'Acoustic:', song: [{ name: 'Two', cover: { name: 'Someone' } }] },
            { encore: 1, song: [{ name: 'Three' }] },
            { encore: 2, song: [] },
          ],
        },
      }),
    );
    expect(show.date).toBe('2023-10-19');
    expect(show.songCount).toBe(3);
    expect(show.sets.map((set) => [set.name, set.encore, set.songs.length])).toEqual([
      ['', 0, 2],
      ['Acoustic', 0, 1],
      ['', 1, 1],
    ]);
    expect(show.sets[1]!.songs[0]).toEqual({ title: 'Two', coverOf: 'Someone', tape: false });
  });

  it('copes with missing details', () => {
    const show = parseSetlist(raw({ venue: { id: 'v', name: 'Somewhere' }, sets: undefined }));
    expect(show).toMatchObject({ songCount: 0, tour: '', venue: { city: '', country: '' } });
  });
});

describe('getShows', () => {
  it('skips future and empty shows, looking further when a page has none', async () => {
    fetchMock
      .mockResolvedValueOnce(page([raw({ eventDate: '01-01-2999' }), raw({ sets: { set: [] } })], 45))
      .mockResolvedValueOnce(page([raw({ id: 'good' })], 45));
    const result = await getShows(newArtist(), { year: '', city: '' });
    expect(result.shows.map((show) => show.id)).toEqual(['good']);
    expect(result.nextPage).toBe(3);
  });

  it('stops after a few empty pages but can continue', async () => {
    fetchMock.mockImplementation(async () => page([raw({ sets: { set: [] } })], 1000));
    expect(await getShows(newArtist(), { year: '', city: '' })).toEqual({ shows: [], nextPage: 4 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('treats a 404 as no results', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 404 }));
    expect(await getShows(newArtist(), { year: '1950', city: '' })).toEqual({ shows: [], nextPage: null });
  });
});

it('lists other performers without the main act or empty setlists', async () => {
  const venue = { id: newArtist(), name: 'Venue' };
  fetchMock.mockResolvedValue(
    page(
      [
        raw({ venue }),
        raw({ venue, id: 'opener', artist: { mbid: 'opener', name: 'Opener' } }),
        raw({ venue, artist: { mbid: 'empty', name: 'Empty' }, sets: { set: [] } }),
      ],
      3,
    ),
  );
  expect((await getOtherPerformers(parseSetlist(raw({ venue })))).map((show) => show.id)).toEqual(['opener']);
  expect(String(fetchMock.mock.calls[0]![0])).toContain('date=19-10-2023');
});

it('reuses recent answers but not failures', async () => {
  const name = newArtist();
  fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }));
  await expect(searchArtists(name)).rejects.toThrow('trouble');
  fetchMock.mockImplementation(async () => Response.json({ artist: [{ mbid: 'a', name }] }));
  await searchArtists(name);
  await searchArtists(name);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

describe('requestSetlistfm', () => {
  const options = { key: 'k', retryMs: 1 };

  it("retries setlist.fm's rate limit, but not the relay's", async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 })).mockResolvedValueOnce(Response.json({ ok: 1 }));
    expect(await requestSetlistfm('/x', {}, options)).toEqual({ ok: 1 });

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response('', { status: 429, headers: { 'x-relay-error': 'relay_rate_limited' } }));
    await expect(requestSetlistfm('/x', {}, options)).rejects.toThrow('Too many requests');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('explains a rejected key', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 403 }));
    await expect(requestSetlistfm('/x', {}, options)).rejects.toThrow("didn't accept your key");
  });
});
