import { UserError } from '../errors';

/** Check a key with a real setlist.fm request. "no-cache" stops the relay answering from its cache. */
export async function testSetlistfmKey(key: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/setlistfm/search/artists?artistName=Radiohead', {
      headers: { 'x-api-key': key, 'Cache-Control': 'no-cache' },
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new UserError("Couldn't reach setlist.fm. Check your connection and try again.");
  }
  if (response.ok) return;
  if (response.status === 401 || response.status === 403) {
    throw new UserError("setlist.fm didn't accept that key. Check that you copied all of it.");
  }
  if (response.status === 429) {
    throw new UserError('Too many requests right now. Wait a minute, then try again.');
  }
  throw new UserError('setlist.fm is having trouble right now. Please try again shortly.');
}
