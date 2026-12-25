import { call } from './api';

/** Spotify's most per request. */
const PLAYLISTS_PER_REQUEST = 50;
const SONGS_PER_REQUEST = 100;
const LIKED_SONGS_PER_REQUEST = 50;

export interface PlaylistSummary {
  id: string;
  url: string;
  name: string;
  owner: string;
  image: string | null;
  /** Null when it isn't known without reading them all. */
  songCount: number | null;
}

/** The user's liked songs, which Spotify keeps apart from playlists. */
export const LIKED_SONGS: PlaylistSummary = {
  id: 'liked',
  url: 'https://open.spotify.com/collection/tracks',
  name: 'Liked Songs',
  owner: '',
  image: null,
  songCount: null,
};

type OnProgress = (read: number, total: number) => void;

/** A song in one of the user's playlists or liked songs. Only kept while the page is open. */
export interface LibrarySong {
  uri: string;
  title: string;
  artists: string[];
  /** The main artist's. */
  artistId: string | null;
  /** The same for every release of one recording. */
  isrc: string | null;
  /** When the album came out: yyyy-MM-dd, or only the year or month for some old ones. */
  released: string;
  /** When it was added to the playlist or liked, or empty for some very old ones. */
  addedAt: string;
}

interface RawPlaylist {
  id: string;
  name: string;
  external_urls?: { spotify?: string };
  owner?: { id?: string; display_name?: string | null };
  images?: { url: string }[] | null;
  items?: { total?: number };
  /** The old name for `items`. */
  tracks?: { total?: number };
}

interface RawEntry {
  added_at?: string | null;
  is_local?: boolean;
  item?: RawSong | null;
  /** The old name for `item`. */
  track?: RawSong | null;
}

interface RawSong {
  type?: string;
  uri: string;
  name: string;
  artists?: { id?: string | null; name: string }[];
  album?: { release_date?: string | null };
  external_ids?: { isrc?: string };
}

interface PageOf<T> {
  items: T[];
  total: number;
}

/** Every playlist in the user's library, except those Spotify makes, which apps can't open. */
export async function getMyPlaylists(): Promise<PlaylistSummary[]> {
  const playlists = await readAll<RawPlaylist | null>('/me/playlists', PLAYLISTS_PER_REQUEST);
  return playlists.flatMap((raw) => {
    if (!raw || raw.owner?.id === 'spotify') return [];
    return [
      {
        id: raw.id,
        url: raw.external_urls?.spotify ?? `https://open.spotify.com/playlist/${raw.id}`,
        name: raw.name || 'Untitled playlist',
        owner: raw.owner?.display_name ?? '',
        // Images come largest first, and the list only needs a thumbnail.
        image: raw.images?.at(-1)?.url ?? null,
        songCount: raw.items?.total ?? raw.tracks?.total ?? 0,
      },
    ];
  });
}

/** A playlist's songs in order, or the liked songs, newest first. `skipped` counts what can't go in another playlist or isn't a song. */
export async function getPlaylistSongs(
  id: string,
  onProgress?: OnProgress,
): Promise<{ songs: LibrarySong[]; skipped: number }> {
  const entries =
    id === LIKED_SONGS.id
      ? await readAll<RawEntry>('/me/tracks', LIKED_SONGS_PER_REQUEST, onProgress)
      : await readAll<RawEntry>(`/playlists/${encodeURIComponent(id)}/items`, SONGS_PER_REQUEST, onProgress);
  const songs = entries.flatMap((entry): LibrarySong[] => {
    const raw = entry.item ?? entry.track;
    if (!raw || entry.is_local || raw.type === 'episode') return [];
    return [
      {
        uri: raw.uri,
        title: raw.name,
        artists: (raw.artists ?? []).map(({ name }) => name),
        artistId: raw.artists?.[0]?.id ?? null,
        isrc: raw.external_ids?.isrc ?? null,
        released: raw.album?.release_date ?? '',
        addedAt: entry.added_at ?? '',
      },
    ];
  });
  return { songs, skipped: entries.length - songs.length };
}

async function readAll<T>(path: string, limit: number, onProgress?: OnProgress): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const response = await call(`${path}?${new URLSearchParams({ limit: String(limit), offset: String(all.length) })}`);
    const { items, total } = (await response.json()) as PageOf<T>;
    all.push(...items);
    onProgress?.(all.length, total);
    if (items.length === 0 || all.length >= total) return all;
  }
}
