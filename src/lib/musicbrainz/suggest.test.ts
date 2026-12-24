import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fuzzyQuery, suggestArtists } from './suggest';

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('artist suggestions', () => {
  it('builds a safe query that allows misspellings', () => {
    expect(fuzzyQuery('Rainbow Kitten Suprise')).toBe('artist:(rainbow~ AND kitten~ AND suprise~)');
    expect(fuzzyQuery('AC/DC OR "x"')).toBe('artist:(ac AND dc AND or AND x)');
    expect(fuzzyQuery('!!!')).toBe('');
  });

  it('keeps up to three close matches', async () => {
    const artists = [100, 90, 70, 65, 20].map((score) => ({ id: `id${score}`, name: `n${score}`, score }));
    fetchMock.mockResolvedValue(Response.json({ artists }));
    expect((await suggestArtists('name')).map(({ mbid }) => mbid)).toEqual(['id100', 'id90', 'id70']);
  });

  it('keeps trying while busy, then gives up quietly', async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 503 }));
    expect(await suggestArtists('name', 0)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('returns nothing when MusicBrainz is unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    expect(await suggestArtists('name')).toEqual([]);
  });
});
