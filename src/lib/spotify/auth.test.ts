import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from '../../test/fakeStorage';
import { getSettings, reloadSettings, updateSettings } from '../storage/settings';
import { challengeFor, finishLogin, getAccessToken, startLogin } from './auth';

const fetchMock = vi.fn<typeof fetch>();
const expired = { accessToken: 'old', refreshToken: 'r1', expiresAt: 0, approvedAt: 5, accountName: 'Sam' };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('sessionStorage', fakeStorage());
  vi.stubGlobal('window', { location: { origin: 'https://app.test' } });
  let queue: Promise<unknown> = Promise.resolve();
  const request = (_name: string, run: () => Promise<unknown>) => (queue = queue.catch(() => {}).then(run));
  vi.stubGlobal('navigator', { locks: { request } });
  reloadSettings();
});

async function begin() {
  const url = new URL(await startLogin('client'));
  return { url, state: url.searchParams.get('state')! };
}

describe('Spotify login', () => {
  it('matches the PKCE example in RFC 7636', async () => {
    expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('exchanges the code and saves the login', async () => {
    const { url, state } = await begin();
    expect(url.searchParams.get('redirect_uri')).toBe('https://app.test/callback');
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ id: 'sam1', display_name: 'Sam' }));
    await finishLogin(new URLSearchParams({ code: 'c', state }));

    const body = fetchMock.mock.calls[0]![1]!.body as URLSearchParams;
    expect(await challengeFor(body.get('code_verifier')!)).toBe(url.searchParams.get('code_challenge'));
    expect(getSettings().spotify).toMatchObject({ accessToken: 'a', refreshToken: 'r', accountName: 'Sam' });
  });

  it('asks for extra permission on top of what was granted, and returns to the same page', async () => {
    updateSettings({ spotifyClientId: 'client', spotify: { ...expired, scopes: ['already-granted'] } });
    const url = new URL(await startLogin('client', { extraScopes: ['extra'], returnTo: '/playlists' }));
    const asked = url.searchParams.get('scope')!;
    expect(asked.split(' ')).toEqual(expect.arrayContaining(['playlist-modify-private', 'already-granted', 'extra']));
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: 'one extra' }),
      )
      .mockResolvedValueOnce(Response.json({ id: 'sam1' }));
    const query = new URLSearchParams({ code: 'c', state: url.searchParams.get('state')! });
    expect(await finishLogin(query)).toBe('/playlists');
    expect(getSettings().spotify?.scopes).toEqual(['one', 'extra']);
  });

  it('rejects a response with the wrong state, and one used twice', async () => {
    const { state } = await begin();
    await expect(finishLogin(new URLSearchParams({ code: 'c', state: 'forged' }))).rejects.toThrow('out of date');
    await expect(finishLogin(new URLSearchParams({ code: 'c', state }))).rejects.toThrow('out of date');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explains a cancelled login and a blocked account', async () => {
    const cancelled = await begin();
    await expect(finishLogin(new URLSearchParams({ error: 'access_denied', state: cancelled.state }))).rejects.toThrow(
      'cancelled',
    );

    const blocked = await begin();
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }))
      .mockResolvedValueOnce(new Response('', { status: 403 }));
    await expect(finishLogin(new URLSearchParams({ code: 'c', state: blocked.state }))).rejects.toThrow('Premium');
    expect(getSettings().spotify).toBeNull();
  });
});

describe('access tokens', () => {
  it('refreshes once for simultaneous requests and keeps the approval date', async () => {
    updateSettings({ spotifyClientId: 'client', spotify: expired });
    fetchMock.mockImplementation(async () =>
      Response.json({ access_token: 'new', refresh_token: 'r2', expires_in: 3600 }),
    );
    expect(await Promise.all([getAccessToken(), getAccessToken()])).toEqual(['new', 'new']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getSettings().spotify).toMatchObject({ refreshToken: 'r2', approvedAt: 5 });
  });

  it('disconnects when the login has expired', async () => {
    updateSettings({ spotifyClientId: 'client', spotify: expired });
    fetchMock.mockResolvedValue(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expect(getAccessToken()).rejects.toThrow('expired');
    expect(getSettings().spotify).toBeNull();
  });

  it('keeps the login when Spotify is only having trouble', async () => {
    updateSettings({ spotifyClientId: 'client', spotify: expired });
    fetchMock.mockResolvedValue(new Response('down', { status: 503 }));
    await expect(getAccessToken()).rejects.toThrow('trouble');
    expect(getSettings().spotify).toEqual(expired);
  });
});
