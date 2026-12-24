import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addTracks, createPlaylist, searchTracks } from './api';

vi.mock('./auth', () => ({ getAccessToken: async () => 'token' }));
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('Spotify requests', () => {
  it('reuses a search, but not a failed one', async () => {
    const item = { id: '1', uri: 'spotify:track:1', name: 'One', artists: [{ name: 'Queen' }] };
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(Response.json({ tracks: { items: [item, null] } }));
    await expect(searchTracks('one')).rejects.toThrow('having trouble');
    expect(await searchTracks('one')).toMatchObject([{ title: 'One', artists: ['Queen'], image: null }]);
    await searchTracks('one');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('waits as long as Spotify asks before trying again', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '3' } }))
      .mockResolvedValueOnce(Response.json({ id: 'p' }));
    const result = createPlaylist({ name: 'n', description: 'd', isPublic: false });
    await vi.advanceTimersByTimeAsync(2900);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect((await result).url).toBe('https://open.spotify.com/playlist/p');
    vi.useRealTimers();
  });

  it('gives up when the wait is long', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429, headers: { 'retry-after': '4000' } }));
    await expect(searchTracks('busy')).rejects.toThrow('slow down');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('adds songs in order, 100 at a time, and reports progress', async () => {
    fetchMock.mockImplementation(async () => Response.json({}));
    const uris = Array.from({ length: 205 }, (_, index) => `u${index}`);
    const progress: number[] = [];
    await addTracks('p', uris, (count) => progress.push(count));
    const sent = fetchMock.mock.calls.map(([, init]) => (JSON.parse(init!.body as string) as { uris: string[] }).uris);
    expect(sent.map((batch) => batch.length)).toEqual([100, 100, 5]);
    expect(sent.flat()).toEqual(uris);
    expect(progress).toEqual([100, 200, 205]);
  });
});
