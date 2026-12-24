import { requestSetlistfm } from './request';

/** Check a key with a real setlist.fm request, so a cached answer can't make a bad key look valid. */
export async function testSetlistfmKey(key: string): Promise<void> {
  await requestSetlistfm('/search/artists', { artistName: 'Radiohead' }, { key, fresh: true });
}
