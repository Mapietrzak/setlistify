import { beforeEach, expect, it, vi } from 'vitest';
import { getMyPlaylists, getPlaylistSongs } from './library';

vi.mock('./auth', () => ({ getAccessToken: async () => 'token' }));
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

it('reads every page of a playlist, counting what it has to leave out', async () => {
  const song = (n: number) => ({ added_at: 'then', item: { type: 'track', uri: `u${n}`, name: `Song ${n}` } });
  const entries: unknown[] = Array.from({ length: 103 }, (_, n) => song(n));
  entries.push({ item: null }, { is_local: true, item: { uri: 'local', name: 'Mine' } });
  entries.push({ item: { type: 'episode', uri: 'e', name: 'Podcast' } }, { track: { uri: 'old', name: 'Old name' } });
  fetchMock.mockImplementation(async (url) => {
    const query = new URL(String(url)).searchParams;
    const offset = Number(query.get('offset'));
    return Response.json({ items: entries.slice(offset, offset + Number(query.get('limit'))), total: entries.length });
  });
  const { songs, skipped } = await getPlaylistSongs('p');
  expect(songs).toHaveLength(104);
  expect(songs.at(-1)).toMatchObject({ uri: 'old', artists: [], isrc: null });
  expect(skipped).toBe(3);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("lists playlists without Spotify's own", async () => {
  const items = [
    { id: 'a', name: 'Mine', owner: { id: 'me', display_name: 'Me' }, items: { total: 4 } },
    { id: 'b', name: 'Discover Weekly', owner: { id: 'spotify' }, items: { total: 30 } },
    null,
  ];
  fetchMock.mockResolvedValue(Response.json({ items, total: 3 }));
  expect(await getMyPlaylists()).toMatchObject([{ id: 'a', name: 'Mine', owner: 'Me', songCount: 4 }]);
});
