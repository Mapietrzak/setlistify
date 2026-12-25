import { UserError } from '../errors';
import { getSettings, reloadSettings, updateSettings } from '../storage/settings';

/** Spotify login: Authorization Code with PKCE. It runs entirely in the browser and needs no client secret. */

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const PENDING_KEY = 'setlistify:spotify-login';
const EXPIRY_MARGIN_MS = 60_000;

/** Only what creating a playlist with cover art needs. Other features ask for more when they're first used. */
const SCOPES = ['playlist-modify-private', 'playlist-modify-public', 'ugc-image-upload'];

export const READ_PLAYLISTS = 'playlist-read-private';
export const READ_LIKED_SONGS = 'user-library-read';

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
}

export function redirectUri(): string {
  return `${window.location.origin}/callback`;
}

export function isClientId(value: string): boolean {
  return /^[0-9a-f]{32}$/i.test(value);
}

interface LoginOptions {
  /** Permission to ask for on top of the usual ones. */
  extraScopes?: string[];
  /** The page to come back to afterwards. */
  returnTo?: string;
}

/** Save the client ID and return the Spotify page to send the user to. */
export async function startLogin(clientId: string, options: LoginOptions = {}): Promise<string> {
  const { extraScopes = [], returnTo = '/setup' } = options;
  const verifier = randomString(48);
  const state = randomString(16);
  // A new login replaces the old one, so ask again for whatever that one had.
  const granted = getSettings().spotify?.scopes ?? [];
  const scopes = new Set([...SCOPES, ...granted, ...extraScopes]);
  updateSettings({ spotifyClientId: clientId });
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, returnTo }));

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: [...scopes].join(' '),
    state,
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
  });
  return `${AUTHORIZE_URL}?${params}`;
}

/** Finish the login using the query string Spotify sent back. Returns the page to go to next. */
export async function finishLogin(query: URLSearchParams): Promise<string> {
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as {
    verifier: string;
    state: string;
    returnTo?: string;
  } | null;
  sessionStorage.removeItem(PENDING_KEY);

  if (!pending || query.get('state') !== pending.state) {
    throw new UserError('This login link is out of date. Go back to setup and connect Spotify again.');
  }
  const error = query.get('error');
  if (error === 'access_denied') {
    throw new UserError('You cancelled the Spotify login. Nothing was connected.');
  }
  const code = query.get('code');
  if (error || !code) throw new UserError("Spotify couldn't complete the login. Please try again.");

  const clientId = getSettings().spotifyClientId;
  const response = await requestToken({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
    code_verifier: pending.verifier,
  });
  if (!response.ok) throw new UserError("Spotify didn't accept the login. Please connect again.");

  const token = (await response.json()) as TokenResponse;
  if (!token.refresh_token) throw new UserError("Spotify didn't send a complete login. Please connect again.");
  const accountName = await fetchAccountName(token.access_token);

  updateSettings({
    spotify: {
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresAt: Date.now() + token.expires_in * 1000,
      approvedAt: Date.now(),
      accountName,
      scopes: token.scope?.split(' ') ?? [],
    },
  });
  return pending.returnTo ?? '/setup';
}

/** A working access token, refreshed when needed. */
export async function getAccessToken(): Promise<string> {
  const usable = usableToken(getSettings());
  if (usable) return usable;

  // Refreshing can replace the refresh token, so only one tab may do it at a time.
  return navigator.locks.request('setlistify:spotify-refresh', async () => {
    const settings = reloadSettings();
    const refreshed = usableToken(settings);
    if (refreshed) return refreshed;
    const session = settings.spotify;
    if (!session) throw new UserError('Connect Spotify first.');

    const response = await requestToken({
      client_id: settings.spotifyClientId,
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (body?.error !== 'invalid_grant') {
        throw new UserError('Spotify is having trouble right now. Please try again shortly.');
      }
      updateSettings({ spotify: null });
      throw new UserError('Your Spotify login has expired. Please connect Spotify again.');
    }

    const token = (await response.json()) as TokenResponse;
    updateSettings({
      spotify: {
        ...session,
        accessToken: token.access_token,
        refreshToken: token.refresh_token ?? session.refreshToken,
        expiresAt: Date.now() + token.expires_in * 1000,
      },
    });
    return token.access_token;
  });
}

function usableToken({ spotify }: ReturnType<typeof getSettings>): string | null {
  return spotify && spotify.expiresAt - EXPIRY_MARGIN_MS > Date.now() ? spotify.accessToken : null;
}

async function fetchAccountName(accessToken: string): Promise<string> {
  const response = await request('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 403) {
    throw new UserError(
      "Spotify won't let this account use your app. The app's owner needs Spotify Premium, and any other account must be added under User Management in the Spotify dashboard.",
    );
  }
  if (!response.ok) throw new UserError('Spotify is having trouble right now. Please try again shortly.');
  const profile = (await response.json()) as { id: string; display_name?: string | null };
  return profile.display_name || profile.id;
}

function requestToken(params: Record<string, string>): Promise<Response> {
  return request(TOKEN_URL, { method: 'POST', body: new URLSearchParams(params) });
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new UserError("Couldn't reach Spotify. Check your connection and try again.");
  }
}

function randomString(bytes: number): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
