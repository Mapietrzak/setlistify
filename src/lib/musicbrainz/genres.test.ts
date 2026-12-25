import { beforeEach, describe, expect, it, vi } from 'vitest';
import { genreGroup } from './genreGroups';
import { findGenres } from './genres';

const tags = (...names: string[]) => names.map((name) => ({ name, count: 1 }));

describe('genreGroup', () => {
  it.each([
    ['latin trap', 'Latin'],
    ['emo rap', 'Hip-hop'],
    ['trip hop', 'Electronic'],
    ['rap metal', 'Metal'],
    ['rap rock', 'Rock'],
    ['alternative r&b', 'R&B and soul'],
    ['pop punk', 'Punk and emo'],
    ['post-punk', 'Indie and alternative'],
    ['dance-pop', 'Pop'],
    ['folk pop', 'Folk'],
    ['reggaeton', 'Latin'],
    ['british', null],
  ])('puts %s in %s', (tag, group) => expect(genreGroup(tags(tag))).toBe(group));

  it('goes by the most votes and ignores tags people disagree with', () => {
    const votes = [
      { name: 'metal', count: -1 },
      { name: 'pop', count: 3 },
      { name: 'classic rock', count: 2 },
      { name: 'hard rock', count: 2 },
    ];
    expect(genreGroup(votes)).toBe('Rock');
    expect(genreGroup([])).toBeNull();
  });
});

describe('findGenres', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  /** Knows every artist except those called "none". */
  async function musicBrainz(input: unknown): Promise<Response> {
    const { pathname, searchParams } = new URL(String(input));
    if (pathname.endsWith('/url')) {
      const urls = searchParams
        .getAll('resource')
        .filter((resource) => !resource.includes('none'))
        .map((resource) => ({ resource, relations: [{ artist: { id: `mb-${resource.split('/').pop()}` } }] }));
      if (urls.length === 0) return new Response(null, { status: 404 });
      return Response.json(searchParams.getAll('resource').length === 1 ? urls[0] : { urls });
    }
    const ids = searchParams.get('query')!.match(/mb-\w+/g)!;
    return Response.json({ artists: ids.map((id) => ({ id, tags: tags('hip hop') })) });
  }

  it('asks in batches, remembers the answers and copes with unknown artists', async () => {
    fetchMock.mockImplementation(musicBrainz);
    const ids = [...Array.from({ length: 59 }, (_, n) => `a${n}`), 'none1', 'a0'];
    const progress: number[][] = [];
    const genres = await findGenres(ids, { gapMs: 0, onProgress: (...counts) => progress.push(counts) });
    expect([genres.get('a58'), genres.get('none1')]).toEqual(['Hip-hop', null]);
    expect(progress).toEqual([
      [0, 60],
      [50, 60],
      [60, 60],
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    await findGenres(ids, { gapMs: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('handles a single artist, known or not', async () => {
    fetchMock.mockImplementation(musicBrainz);
    expect((await findGenres(['solo'], { gapMs: 0 })).get('solo')).toBe('Hip-hop');
    expect((await findGenres(['none2'], { gapMs: 0 })).get('none2')).toBeNull();
  });

  it('keeps trying while busy, and gives up with a clear message', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 })).mockRejectedValueOnce(new TypeError('x'));
    fetchMock.mockImplementation(musicBrainz);
    expect((await findGenres(['busy'], { gapMs: 0 })).get('busy')).toBe('Hip-hop');
    fetchMock.mockImplementation(async () => new Response(null, { status: 503 }));
    await expect(findGenres(['busier'], { gapMs: 0 })).rejects.toThrow('MusicBrainz');
  });

  it('stops when no longer wanted', async () => {
    fetchMock.mockImplementation(musicBrainz);
    await expect(findGenres(['late'], { gapMs: 0, signal: AbortSignal.abort() })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
