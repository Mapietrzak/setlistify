import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from '../../test/fakeStorage';
import { placeName } from '../format';
import { reloadSettings, updateSettings } from '../storage/settings';
import { getNearbyShows, getOtherPerformers, getRecentShows, getShows, searchArtists } from './client';
import type { RawSetlist } from './parse';
import { parseSetlist, setlistIdFrom } from './parse';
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

  it('gives the state only where people use it', () => {
    const place = (name: string, stateCode: string, code: string, country: string) => {
      const { venue } = parseSetlist(
        raw({ venue: { id: 'v', name: '', city: { name, stateCode, country: { code, name: country } } } }),
      );
      return placeName(venue);
    };
    expect(place('Duluth', 'GA', 'US', 'United States')).toBe('Duluth, GA, USA');
    expect(place('Toronto', 'ON', 'CA', 'Canada')).toBe('Toronto, ON, Canada');
    expect(place('Dublin', '07', 'IE', 'Ireland')).toBe('Dublin, Ireland');
  });

  it('copes with missing details', () => {
    const show = parseSetlist(raw({ venue: { id: 'v', name: 'Somewhere' }, sets: undefined }));
    expect(show).toMatchObject({ songCount: 0, tour: '', venue: { city: '', country: '' } });
  });
});

describe('getShows', () => {
  it('skips future shows, looking further when a page has nothing else', async () => {
    fetchMock
      .mockResolvedValueOnce(page([raw({ eventDate: '01-01-2999' })], 45))
      .mockResolvedValueOnce(page([raw({ id: 'good' }), raw({ id: 'empty', sets: { set: [] } })], 45));
    const result = await getShows(newArtist(), { year: '', city: '' });
    expect(result.shows.map((show) => show.id)).toEqual(['good', 'empty']);
    expect(result.nextPage).toBe(3);
  });

  it('stops after a few pages of future shows but can continue', async () => {
    fetchMock.mockImplementation(async () => page([raw({ eventDate: '01-01-2999' })], 1000));
    expect(await getShows(newArtist(), { year: '', city: '' })).toEqual({ shows: [], nextPage: 4 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('treats a 404 as no results', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 404 }));
    expect(await getShows(newArtist(), { year: '1950', city: '' })).toEqual({ shows: [], nextPage: null });
  });
});

it('lists other performers without the main act, even with no songs', async () => {
  const venue = { id: newArtist(), name: 'Venue' };
  fetchMock.mockResolvedValue(
    page(
      [
        raw({ venue }),
        raw({ venue, id: 'opener', artist: { mbid: 'opener', name: 'Opener' } }),
        raw({ venue, id: 'empty', artist: { mbid: 'empty', name: 'Empty' }, sets: { set: [] } }),
      ],
      3,
    ),
  );
  expect((await getOtherPerformers(parseSetlist(raw({ venue })))).map((show) => show.id)).toEqual(['opener', 'empty']);
  expect(String(fetchMock.mock.calls[0]![0])).toContain('date=19-10-2023');
});

it('finds the setlist ID in a link', () => {
  const id = setlistIdFrom;
  expect(id('https://www.setlist.fm/setlist/wisp/2026/gas-south-arena-duluth-ga-7b7272a4.html')).toBe('7b7272a4');
  expect(id('www.setlist.fm/setlist/wisp/2026/arena-7b7272a4.html?x=1#y')).toBe('7b7272a4');
  expect(id('https://www.setlist.fm/show/2027-02-18/globe-hall-33be68bd.html?setlist=b7b7da2')).toBe('b7b7da2');
  expect(id('https://www.setlist.fm/show/2027-02-18/globe-hall-33be68bd.html')).toBeNull();
  expect(id('https://evil.com/setlist/wisp/2026/arena-7b7272a4.html')).toBeNull();
  expect(id('not a link')).toBeNull();
});

it('separates recent setlists from upcoming shows', async () => {
  fetchMock.mockResolvedValue(
    page(
      [
        raw({ id: 'soon', eventDate: '01-01-2999', sets: { set: [] } }),
        raw({ sets: { set: [] } }),
        raw({ id: 'last' }),
      ],
      3,
    ),
  );
  const { past, upcoming } = await getRecentShows(newArtist());
  expect([past, upcoming].map((shows) => shows.map(({ id }) => id))).toEqual([['last'], ['soon']]);
});

describe('getNearbyShows', () => {
  it('reads until there are enough shows from before the date', async () => {
    const day = (number: number, month: string) =>
      raw({ eventDate: `${String(number).padStart(2, '0')}-${month}-2023` });
    fetchMock.mockResolvedValueOnce(page([day(1, '08'), day(1, '07')], 100)).mockResolvedValueOnce(
      page(
        Array.from({ length: 9 }, (_, index) => day(index + 1, '05')),
        100,
      ),
    );
    expect(await getNearbyShows(newArtist(), '2023-06-01')).toHaveLength(11);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('looks at last year for a show in January', async () => {
    fetchMock.mockImplementation(async () => page([raw()], 1));
    await getNearbyShows(newArtist(), '2023-01-05');
    expect(fetchMock.mock.calls.map(([url]) => String(url).match(/year=(\d+)/)![1])).toEqual(['2023', '2022']);
  });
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

  it("only skips the relay's cache when asked to", async () => {
    fetchMock.mockImplementation(async () => Response.json({}));
    await requestSetlistfm('/x', {}, options);
    await requestSetlistfm('/x', {}, { ...options, fresh: true });
    expect(fetchMock.mock.calls.map(([, init]) => init!.cache)).toEqual([undefined, 'no-store']);
  });

  it('explains a rejected key', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 403 }));
    await expect(requestSetlistfm('/x', {}, options)).rejects.toThrow("didn't accept your key");
  });
});
