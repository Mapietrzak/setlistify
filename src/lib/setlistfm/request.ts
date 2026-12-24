import { UserError } from '../errors';

const MAX_ATTEMPTS = 3;

interface RequestOptions {
  key: string;
  /** Skip the relay's cache. */
  fresh?: boolean;
  /** Base wait before retrying when setlist.fm says to slow down. */
  retryMs?: number;
}

/** GET a setlist.fm endpoint through the relay. A 404 becomes null, since that's how setlist.fm says "no results". */
export async function requestSetlistfm<T>(
  path: string,
  params: Record<string, string>,
  { key, fresh = false, retryMs = 1000 }: RequestOptions,
): Promise<T | null> {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(`/api/setlistfm${path}?${query}`, {
        headers: { 'x-api-key': key, ...(fresh && { 'Cache-Control': 'no-cache' }) },
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });
      if (response.ok) return (await response.json()) as T;
    } catch {
      throw new UserError("Couldn't reach setlist.fm. Check your connection and try again.");
    }

    const relayError = response.headers.get('x-relay-error');
    if (response.status === 404 && !relayError) return null;
    if (response.status === 401 || response.status === 403) {
      throw new UserError("setlist.fm didn't accept your key. Check that you copied all of it.");
    }
    if (response.status === 429) {
      // The relay's own limit lasts a minute, so only setlist.fm's short limit is worth retrying.
      if (!relayError && attempt < MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, retryMs * attempt));
        continue;
      }
      throw new UserError('Too many requests right now. Wait a minute, then try again.');
    }
    throw new UserError('setlist.fm is having trouble right now. Please try again shortly.');
  }
}
