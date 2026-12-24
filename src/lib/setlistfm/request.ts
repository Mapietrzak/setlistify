import { UserError } from '../errors';

const MAX_ATTEMPTS = 6;

/** When setlist.fm says to slow down, every request waits, or they'd keep getting in each other's way. */
let pausedUntil = 0;

async function waitForPause(): Promise<void> {
  while (pausedUntil > Date.now()) {
    // Spread out, so the waiting requests don't all go at once.
    const spread = Math.random() * (pausedUntil - Date.now());
    await new Promise((resolve) => setTimeout(resolve, pausedUntil - Date.now() + spread));
  }
}

interface RequestOptions {
  key: string;
  /** Skip the relay's cache. */
  fresh?: boolean;
  /** Wait before retrying when setlist.fm says to slow down. Its limit is per second. */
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
    await waitForPause();
    let response: Response;
    try {
      response = await fetch(`/api/setlistfm${path}?${query}`, {
        headers: { 'x-api-key': key, ...(fresh && { 'Cache-Control': 'no-cache' }) },
        // Browsers turn "no-store" into a header that skips the relay's cache too. The relay already stops them storing answers.
        ...(fresh && { cache: 'no-store' }),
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
        pausedUntil = Math.max(pausedUntil, Date.now() + retryMs);
        continue;
      }
      throw new UserError('Too many requests right now. Wait a minute, then try again.');
    }
    throw new UserError('setlist.fm is having trouble right now. Please try again shortly.');
  }
}
