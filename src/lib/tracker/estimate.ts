import type { Show } from '../setlistfm/parse';
import { performedSongs } from './year';

const MAX_SHOWS = 8;
const MAX_DAYS = 90;
/** Fewer shows than this on the same tour say too little on their own. */
const MIN_TOUR_SHOWS = 3;
const DAY_MS = 86_400_000;

export interface EstimatedSong {
  key: string;
  title: string;
  coverOf: string | null;
  /** How many of the shows used had this song. */
  playedAt: number;
  /** Played at half or more of them. */
  likely: boolean;
}

export interface Estimate {
  /** The shows it's based on, oldest first. */
  basis: Show[];
  /** In the order they're usually played. */
  songs: EstimatedSong[];
}

/** Guess an unknown setlist from the same artist's nearest shows. */
export function estimateSetlist(target: { id: string; date: string; tour: string }, shows: Show[]): Estimate {
  const daysAway = (show: Show) => Math.abs(Date.parse(show.date) - Date.parse(target.date)) / DAY_MS;
  const nearby = shows.filter((show) => show.id !== target.id && show.songCount > 0 && daysAway(show) <= MAX_DAYS);
  const sameTour = nearby.filter((show) => target.tour && show.tour === target.tour);
  const closest = (sameTour.length >= MIN_TOUR_SHOWS ? sameTour : nearby)
    .toSorted((a, b) => daysAway(a) - daysAway(b))
    .slice(0, MAX_SHOWS);

  // Leave out setlists that were only partly filled in, and short radio or festival spots.
  const counts = closest.map((show) => show.songCount).toSorted((a, b) => a - b);
  const usual = counts[Math.floor(counts.length / 2)] ?? 0;
  const basis = closest.filter((show) => show.songCount >= usual / 2).toSorted((a, b) => a.date.localeCompare(b.date));

  const songs = new Map<string, EstimatedSong & { positions: number }>();
  for (const show of basis) {
    const played = new Map(performedSongs(show).map((song, index) => [song.key, { song, index }]));
    for (const [key, { song, index }] of played) {
      const known = songs.get(key) ?? {
        key,
        title: song.title,
        coverOf: song.coverOf,
        playedAt: 0,
        likely: false,
        positions: 0,
      };
      known.playedAt++;
      known.positions += index / show.songCount;
      songs.set(key, known);
    }
  }
  return {
    basis,
    songs: [...songs.values()]
      .toSorted((a, b) => a.positions / a.playedAt - b.positions / b.playedAt)
      .map(({ positions: _, ...song }) => ({ ...song, likely: song.playedAt >= basis.length / 2 })),
  };
}

/** Guess what an artist will play next from their latest shows, given newest first. */
export function forecastSetlist(shows: Show[]): Estimate {
  const [latest] = shows;
  return latest ? estimateSetlist({ id: '', date: latest.date, tour: latest.tour }, shows) : { basis: [], songs: [] };
}
