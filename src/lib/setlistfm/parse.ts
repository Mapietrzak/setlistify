/** The parts of setlist.fm's responses the app uses. */
export interface RawSetlist {
  id: string;
  url: string;
  /** dd-MM-yyyy */
  eventDate: string;
  artist: RawArtist;
  venue: { id: string; name: string; city?: RawCity };
  tour?: { name?: string };
  sets?: { set?: { name?: string; encore?: number; song?: RawSong[] }[] };
}

interface RawCity {
  name?: string;
  stateCode?: string;
  country?: { code?: string; name?: string };
}

export interface RawArtist {
  mbid: string;
  name: string;
  disambiguation?: string;
}

interface RawSong {
  name?: string;
  tape?: boolean;
  cover?: { name: string };
}

export interface Artist {
  mbid: string;
  name: string;
  disambiguation: string;
}

export interface Song {
  title: string;
  /** The original artist, when this is a cover. */
  coverOf: string | null;
  /** Intro or walk-on music played from a recording, not performed. */
  tape: boolean;
  /** A guess from nearby shows, not something anyone recorded. */
  estimated?: boolean;
}

export interface SongSet {
  name: string;
  /** 1 for the first encore, 2 for the second. 0 for the main set. */
  encore: number;
  songs: Song[];
}

export interface Show {
  id: string;
  url: string;
  /** yyyy-MM-dd */
  date: string;
  artist: Artist;
  /** `city` includes the state where people usually give it, such as "Duluth, GA". */
  venue: { id: string; name: string; city: string; country: string };
  tour: string;
  sets: SongSet[];
  /** Performed songs, without tapes. */
  songCount: number;
  /** True when the user filled in the songs. */
  filled?: boolean;
  /** True when the user filled in the songs, and setlist.fm has since got its own. */
  hasOfficial?: boolean;
}

/** Elsewhere the codes are often just numbers that nobody would recognise. */
const COUNTRIES_WITH_STATES = ['US', 'CA', 'AU'];

function cityName({ name = '', stateCode, country }: RawCity): string {
  const hasState = name && stateCode && COUNTRIES_WITH_STATES.includes(country?.code ?? '');
  return hasState ? `${name}, ${stateCode}` : name;
}

export function parseArtist(raw: RawArtist): Artist {
  return { mbid: raw.mbid, name: raw.name, disambiguation: raw.disambiguation ?? '' };
}

export function parseSetlist(raw: RawSetlist): Show {
  const sets = (raw.sets?.set ?? [])
    .map((set) => ({
      name: set.name?.trim().replace(/:$/, '') ?? '',
      encore: set.encore ?? 0,
      // Songs without a name are ones nobody could identify.
      songs: (set.song ?? []).flatMap((song) => {
        const title = song.name?.trim();
        return title ? [{ title, coverOf: song.cover?.name ?? null, tape: Boolean(song.tape) }] : [];
      }),
    }))
    .filter((set) => set.songs.length > 0);

  return {
    id: raw.id,
    url: raw.url,
    date: flipDate(raw.eventDate),
    artist: parseArtist(raw.artist),
    venue: {
      id: raw.venue.id,
      name: raw.venue.name,
      city: cityName(raw.venue.city ?? {}),
      country: raw.venue.city?.country?.code === 'US' ? 'USA' : (raw.venue.city?.country?.name ?? ''),
    },
    tour: raw.tour?.name ?? '',
    sets,
    songCount: sets.flatMap((set) => set.songs).filter((song) => !song.tape).length,
  };
}

/** The setlist ID in a setlist.fm link, or null if there isn't one. */
export function setlistIdFrom(link: string): string | null {
  const text = link.trim();
  let url: URL;
  try {
    url = new URL(/^https?:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/(^|\.)setlist\.fm$/i.test(url.hostname)) return null;
  // Links to a whole night end in an ID for the night, and name the setlist separately.
  const id = url.searchParams.get('setlist') ?? url.pathname.match(/^\/setlist\/.*-([0-9a-f]+)\.html$/i)?.[1] ?? '';
  return /^[0-9a-f]+$/i.test(id) ? id.toLowerCase() : null;
}

/** Swap between setlist.fm's dd-MM-yyyy and yyyy-MM-dd. */
export function flipDate(date: string): string {
  return date.split('-').reverse().join('-');
}
