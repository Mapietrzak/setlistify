import { getShow } from '../setlistfm/client';
import type { Artist, Show } from '../setlistfm/parse';
import type { FilledSet } from '../storage/showLog';
import { getLog } from '../storage/showLog';

const OWN_PREFIX = 'own-';

/** The ID for an act the user added to a night themselves. */
export function ownActId(nightId: string, artist: Artist): string {
  return `${OWN_PREFIX}${nightId}-${artist.mbid}`;
}

export function isOwnAct(id: string): boolean {
  return id.startsWith(OWN_PREFIX);
}

/** A show with the user's own songs in place of whatever setlist.fm has. */
export function withFilledSongs(show: Show, filled: FilledSet | undefined): Show {
  if (!filled) return show;
  const songs = filled.songs.map(({ title, coverOf, sure }) => ({ title, coverOf, tape: false, estimated: !sure }));
  return {
    ...show,
    sets: [{ name: '', encore: 0, songs }],
    songCount: songs.length,
    filled: true,
    hasOfficial: show.songCount > 0,
  };
}

/** An act setlist.fm doesn't list, at the same place and time as the main one. */
export function ownAct(id: string, main: Show, filled: FilledSet): Show | null {
  if (!filled.act) return null;
  const show = { ...main, id, artist: filled.act.artist, tour: '', sets: [], songCount: 0 };
  return withFilledSongs(show, filled);
}

/** Get any show in the log, with the user's own songs where they've added some. */
export async function loadShow(id: string): Promise<Show> {
  const filled = getLog().sets[id];
  if (filled?.act) return ownAct(id, await getShow(filled.act.nightId), filled)!;
  return withFilledSongs(await getShow(id), filled);
}
