/**
 * Relay for the setlist.fm API, which blocks direct browser calls.
 * It forwards the user's own key and never stores or logs it.
 */

const PREFIX = '/api/setlistfm';
const UPSTREAM = 'https://api.setlist.fm/rest/1.0';

/** setlist.fm's terms only allow caching for short periods. */
const CACHE_SECONDS = 600;
const TIMEOUT_MS = 15_000;

const ID = '[A-Za-z0-9-]+';
const ALLOWED_PATHS = [
  /^\/search\/(artists|setlists|venues|cities)$/,
  new RegExp(`^/artist/${ID}(/setlists)?$`),
  new RegExp(`^/venue/${ID}(/setlists)?$`),
  new RegExp(`^/setlist/${ID}$`),
  /^\/user\/[^/]+\/attended$/,
];

export interface RelayDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  cache: Pick<Cache, 'match' | 'put'>;
  waitUntil: (promise: Promise<unknown>) => void;
  allowRequest: (ip: string) => Promise<boolean>;
}

export async function handleSetlistfm(request: Request, deps: RelayDeps): Promise<Response> {
  if (request.method !== 'GET') return failure(405, 'method_not_allowed', { Allow: 'GET' });

  const url = new URL(request.url);
  const path = url.pathname.slice(PREFIX.length);
  if (!ALLOWED_PATHS.some((allowed) => allowed.test(path))) return failure(404, 'unknown_path');

  const apiKey = request.headers.get('x-api-key')?.trim();
  if (!apiKey) return failure(401, 'missing_key');

  // Same query in a different order should share one cache entry. The key is never part of it.
  url.searchParams.sort();
  const target = `${UPSTREAM}${path}${url.search}`;
  // "no-cache" lets the setup wizard test a key for real. Users' own pages are never shared.
  const useCache = !path.startsWith('/user/') && !/no-cache|no-store/i.test(request.headers.get('cache-control') ?? '');

  if (useCache) {
    const hit = await deps.cache.match(target);
    if (hit) return reply(hit.body, 200, 'HIT');
  }

  // Only requests that go on to setlist.fm count towards the limit.
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (!(await deps.allowRequest(ip))) return failure(429, 'relay_rate_limited', { 'Retry-After': '60' });

  let upstream: Response;
  try {
    upstream = await deps.fetch(target, {
      headers: { 'x-api-key': apiKey, Accept: 'application/json' },
      // Never follow a redirect, which could send the key to another host.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return failure(502, 'setlistfm_unreachable');
  }
  if (upstream.status >= 300 && upstream.status < 400) return failure(502, 'setlistfm_redirected');

  const body = await upstream.text();
  if (useCache && upstream.status === 200) {
    const copy = new Response(body, {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
    });
    deps.waitUntil(deps.cache.put(target, copy));
  }

  const retryAfter = upstream.headers.get('retry-after');
  return reply(body, upstream.status, useCache ? 'MISS' : 'BYPASS', retryAfter ? { 'Retry-After': retryAfter } : {});
}

function reply(body: BodyInit | null, status: number, cache: string, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Relay-Cache': cache,
      ...extra,
    },
  });
}

/** An error from the relay itself. The X-Relay-Error header tells it apart from a setlist.fm error. */
function failure(status: number, error: string, extra: Record<string, string> = {}): Response {
  return Response.json(
    { error },
    { status, headers: { 'Cache-Control': 'no-store', 'X-Relay-Error': error, ...extra } },
  );
}
