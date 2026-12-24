import { UserError } from '../errors';
import { getAccessToken } from './auth';

const API_URL = 'https://api.spotify.com/v1';
const MAX_ATTEMPTS = 4;
const MAX_WAIT_SECONDS = 30;
/** Spotify's most per search. */
const SEARCH_LIMIT = 10;
/** Spotify's most per request for an artist's albums. */
const RELEASE_LIMIT = 10;
/** Spotify's most per request. */
const TRACKS_PER_REQUEST = 100;

export interface Track {
  id: string;
  uri: string;
  url: string;
  title: string;
  artists: string[];
  /** In the same order as `artists`. */
  artistIds: string[];
  album: string;
  image: string | null;
}

interface RawTrack {
  id: string;
  uri: string;
  name: string;
  external_urls?: { spotify?: string };
  artists: { id: string; name: string }[];
  album?: { name?: string; images?: { url: string; width: number | null }[] };
}

export interface Playlist {
  id: string;
  url: string;
}

const searches = new Map<string, Promise<Track[]>>();

/** Search for songs. Answers are kept until the page is reloaded, so trying again after an error is quick. */
export function searchTracks(query: string): Promise<Track[]> {
  const cached = searches.get(query);
  if (cached) return cached;
  const params = new URLSearchParams({ q: query, type: 'track', limit: String(SEARCH_LIMIT) });
  const result = call(`/search?${params}`)
    .then((response) => response.json() as Promise<{ tracks?: { items?: (RawTrack | null)[] } }>)
    .then((data) => (data.tracks?.items ?? []).filter((item) => item !== null).map(parseTrack));
  searches.set(query, result);
  result.catch(() => searches.delete(query));
  return result;
}

export interface Release {
  id: string;
  name: string;
  /** yyyy-MM-dd, or only the year or month for some old ones. */
  date: string;
  type: 'album' | 'single';
}

/** An artist's newest albums or singles. */
export async function getReleases(artistId: string, type: Release['type']): Promise<Release[]> {
  const params = new URLSearchParams({ include_groups: type, limit: String(RELEASE_LIMIT) });
  const response = await call(`/artists/${encodeURIComponent(artistId)}/albums?${params}`);
  const data = (await response.json()) as { items: { id: string; name: string; release_date: string }[] };
  return data.items.map(({ id, name, release_date }) => ({ id, name, date: release_date, type }));
}

/** The songs on an album or single, up to the first 50. */
export async function getReleaseSongs(id: string): Promise<{ title: string; artistIds: string[] }[]> {
  const response = await call(`/albums/${encodeURIComponent(id)}`);
  const data = (await response.json()) as { tracks: { items: Pick<RawTrack, 'name' | 'artists'>[] } };
  return data.tracks.items.map(({ name, artists }) => ({ title: name, artistIds: artists.map((artist) => artist.id) }));
}

export async function createPlaylist(details: {
  name: string;
  description: string;
  isPublic: boolean;
}): Promise<Playlist> {
  const { name, description, isPublic } = details;
  const response = await call('/me/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, description, public: isPublic }),
  });
  const data = (await response.json()) as { id: string; external_urls?: { spotify?: string } };
  return { id: data.id, url: data.external_urls?.spotify ?? `https://open.spotify.com/playlist/${data.id}` };
}

/** Add songs in order. `onAdded` hears how many are in after each batch, so a retry can carry on from there. */
export async function addTracks(playlistId: string, uris: string[], onAdded?: (count: number) => void): Promise<void> {
  for (let start = 0; start < uris.length; start += TRACKS_PER_REQUEST) {
    const batch = uris.slice(start, start + TRACKS_PER_REQUEST);
    await call(`/playlists/${encodeURIComponent(playlistId)}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uris: batch }),
    });
    onAdded?.(start + batch.length);
  }
}

/** Set the cover from base64 JPEG data. */
export async function uploadCover(playlistId: string, jpegBase64: string): Promise<void> {
  await call(`/playlists/${encodeURIComponent(playlistId)}/images`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/jpeg' },
    body: jpegBase64,
  });
}

function parseTrack(raw: RawTrack): Track {
  // Images come largest first, and the list only needs a thumbnail.
  const image = raw.album?.images?.at(-1)?.url ?? null;
  return {
    id: raw.id,
    uri: raw.uri,
    url: raw.external_urls?.spotify ?? `https://open.spotify.com/track/${raw.id}`,
    title: raw.name,
    artists: raw.artists.map((artist) => artist.name),
    artistIds: raw.artists.map((artist) => artist.id),
    album: raw.album?.name ?? '',
    image,
  };
}

/** Send a request, waiting and trying again when Spotify asks for it. */
export async function call(
  path: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const token = await getAccessToken();
    let response: Response;
    try {
      response = await fetch(API_URL + path, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new UserError("Couldn't reach Spotify. Check your connection and try again.");
    }
    if (response.ok) return response;

    if (response.status === 429) {
      const wait = Number(response.headers.get('retry-after')) || attempt * 2;
      if (attempt < MAX_ATTEMPTS && wait <= MAX_WAIT_SECONDS) {
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
        continue;
      }
      throw new UserError('Spotify is asking us to slow down. Wait a few minutes, then try again.');
    }
    if (response.status === 401) {
      throw new UserError('Spotify no longer accepts this login. Go to setup and connect Spotify again.');
    }
    if (response.status === 403) {
      throw new UserError(
        "Spotify didn't allow that. Try connecting Spotify again in setup, and check that the app's owner still has Premium.",
      );
    }
    if (response.status === 404) throw new UserError("Spotify can't find that any more. It may have been deleted.");
    throw new UserError('Spotify is having trouble right now. Please try again shortly.');
  }
}
