import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getReleases, getReleaseSongs, searchTracks } from './api';
import { findNewSongs } from './newSongs';

vi.mock('./api');

const track = (title: string, artist: string, artistId: string) => ({
  id: title,
  uri: '',
  url: '',
  title,
  artists: [artist],
  artistIds: [artistId],
  album: '',
  image: null,
});
const songs: Record<string, string[]> = {
  album: ['Hello', 'Early Single (feat. Someone)', 'Hello - Live'],
  single: ['Early Single', 'B-side'],
};

beforeEach(() => {
  vi.mocked(searchTracks)
    .mockReset()
    .mockResolvedValue([track('Known', 'The Band', 'right')]);
  vi.mocked(getReleases).mockImplementation(async (_, type) =>
    type === 'album'
      ? [
          { id: 'deluxe', name: 'Old Album (Deluxe)', date: '2026-11-01', type },
          { id: 'album', name: 'New Album', date: '2026-10-01', type },
          { id: 'old', name: 'Old Album', date: '2025-01-01', type },
          { id: 'future', name: 'Next Album', date: '2027-01-01', type },
        ]
      : [{ id: 'single', name: 'Early Single', date: '2026-09-02', type }],
  );
  vi.mocked(getReleaseSongs).mockImplementation(async (id) =>
    (songs[id] ?? ['Wrong']).map((title) => ({ title, artistIds: ['right'] })),
  );
});

describe('findNewSongs', () => {
  it('lists each new song once, without live versions, reissues or anything unreleased', async () => {
    const found = await findNewSongs('Band', ['Known'], '2026-09-01', '2026-12-24');
    expect(found.map(({ title, release }) => [title, release])).toEqual([
      ['Hello', 'New Album'],
      ['Early Single', 'New Album'],
      ['B-side', 'Early Single'],
    ]);
  });

  it("stays quiet when it can't tell who the artist is", async () => {
    vi.mocked(searchTracks).mockResolvedValue([track('Known', 'Another Band', 'wrong')]);
    expect(await findNewSongs('Band', ['Known'], '2026-09-01', '2026-12-24')).toEqual([]);
    expect(getReleases).not.toHaveBeenCalled();
  });
});
