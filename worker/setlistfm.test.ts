import { describe, expect, it, vi } from 'vitest';
import { handleSetlistfm, type RelayDeps } from './setlistfm';

const SEARCH = '/api/setlistfm/search/artists?artistName=Genesis';

function setup(upstream: () => Response = () => new Response('{"ok":true}')) {
  const store = new Map<string, Response>();
  const fetch = vi.fn<RelayDeps['fetch']>(async () => upstream());
  const deps: RelayDeps = {
    fetch,
    cache: {
      match: async (key) => store.get(String(key))?.clone(),
      put: async (key, value) => void store.set(String(key), value),
    },
    waitUntil: () => {},
    allowRequest: async () => true,
  };
  const call = (path: string, headers: Record<string, string> = { 'x-api-key': 'secret' }, method = 'GET') =>
    handleSetlistfm(new Request(`https://app.test${path}`, { method, headers }), deps);
  return { call, deps, fetch, store };
}

describe('setlist.fm relay', () => {
  it('forwards the key to setlist.fm without following redirects', async () => {
    const { call, fetch } = setup();
    const res = await call(SEARCH);
    expect(res.status).toBe(200);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://api.setlist.fm/rest/1.0/search/artists?artistName=Genesis');
    expect(init).toMatchObject({ headers: { 'x-api-key': 'secret' }, redirect: 'manual' });
  });

  it.each([
    '/api/setlistfm/',
    '/api/setlistfm/user/someone',
    '/api/setlistfm/artist/abc/other',
    '/api/setlistfm/artist/../../secret',
    '/api/setlistfm//evil.test/search/artists',
  ])('rejects %s', async (path) => {
    const { call, fetch } = setup();
    expect((await call(path)).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('only accepts GET requests that have a key', async () => {
    const { call, fetch } = setup();
    expect((await call(SEARCH, { 'x-api-key': 'secret' }, 'POST')).status).toBe(405);
    expect((await call(SEARCH, {})).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('caches by URL, ignoring parameter order, and never stores the key', async () => {
    const { call, fetch, store } = setup();
    await call('/api/setlistfm/search/setlists?venueId=1&date=2');
    const second = await call('/api/setlistfm/search/setlists?date=2&venueId=1');
    expect(second.headers.get('x-relay-cache')).toBe('HIT');
    expect(await second.json()).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [key, value] = [...store][0]!;
    expect(key + JSON.stringify([...value.headers])).not.toContain('secret');
  });

  it('skips the cache when testing a key, so a bad key cannot look valid', async () => {
    let status = 200;
    const { call } = setup(() => new Response('{}', { status }));
    await call(SEARCH);
    status = 403;
    const res = await call(SEARCH, { 'x-api-key': 'bad', 'cache-control': 'no-cache' });
    expect(res.status).toBe(403);
  });

  it('does not cache errors or user pages', async () => {
    const failing = setup(() => new Response('{}', { status: 404 }));
    expect((await failing.call(SEARCH)).status).toBe(404);
    expect(failing.store.size).toBe(0);

    const user = setup();
    await user.call('/api/setlistfm/user/someone/attended');
    expect(user.store.size).toBe(0);
  });

  it('still gives saved answers to someone over the limit', async () => {
    const { call, deps, fetch } = setup();
    await call(SEARCH);
    deps.allowRequest = async () => false;
    expect((await call(SEARCH)).headers.get('x-relay-cache')).toBe('HIT');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports rate limits, redirects and network failures', async () => {
    const limited = setup();
    limited.deps.allowRequest = async () => false;
    expect((await limited.call(SEARCH)).status).toBe(429);
    expect(limited.fetch).not.toHaveBeenCalled();

    const redirected = setup(() => new Response(null, { status: 302, headers: { location: 'https://evil.test' } }));
    expect((await redirected.call(SEARCH)).headers.get('x-relay-error')).toBe('setlistfm_redirected');

    const down = setup(() => {
      throw new Error('network');
    });
    expect((await down.call(SEARCH)).headers.get('x-relay-error')).toBe('setlistfm_unreachable');
  });
});
