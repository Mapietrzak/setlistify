import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '../../lib/errors';
import { countLabel } from '../../lib/format';
import type { Match } from '../../lib/matching/match';
import { matchSongs } from '../../lib/matching/match';
import type { Track } from '../../lib/spotify/api';
import { searchTracks } from '../../lib/spotify/api';
import type { KeyedSong } from '../../lib/tracker/year';
import { LoadError } from '../shows/Status';
import { SongRow } from './SongRow';

export interface ReviewGroup {
  id: string;
  heading: string;
  songs: KeyedSong[];
}

/** What the user settled on for a song. */
export interface Pick {
  key: string;
  /** Null if it wasn't found or was left out. */
  uri: string | null;
}

interface ReviewProps {
  /** Must stay the same object while the page is open, or matching starts over. */
  groups: ReviewGroup[];
  /** True once saving has started and songs can't change. */
  locked: boolean;
  children: (picks: Pick[], ready: boolean) => ReactNode;
}

/** Matches songs to Spotify and lets the user fix them. The form for saving goes in `children`. */
export function Review({ groups, locked, children }: ReviewProps) {
  const songs = useMemo(() => groups.flatMap((group) => group.songs), [groups]);
  const [matches, setMatches] = useState<Record<number, Match>>({});
  const [choices, setChoices] = useState<Record<number, Track>>({});
  const [leftOut, setLeftOut] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const report = (index: number, match: Match) => setMatches((current) => ({ ...current, [index]: match }));
    setError('');
    matchSongs(searchTracks, songs, report, controller.signal).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [songs, attempt]);

  const rows = songs.map((song, index) => ({
    song,
    index,
    match: matches[index],
    track: choices[index] ?? matches[index]?.track ?? null,
    sure: Boolean(choices[index] ?? matches[index]?.sure),
    leftOut: leftOut.has(index),
  }));
  const done = rows.filter((row) => row.match).length;
  const matching = done < songs.length;
  const wanted = rows.filter((row) => !row.leftOut);
  const found = wanted.filter((row) => row.track).length;
  const missing = wanted.filter((row) => row.match && !row.track).length;
  const unsure = wanted.filter((row) => row.track && !row.sure).length;
  const picks = rows.map((row) => ({ key: row.song.key, uri: row.leftOut ? null : (row.track?.uri ?? null) }));

  function toggle(index: number) {
    setLeftOut((current) => {
      const next = new Set(current);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }

  let start = 0;
  return (
    <>
      <div role="status" className="mt-8 text-lg">
        {matching
          ? !error && `Finding songs on Spotify… ${done} of ${songs.length}`
          : [
              `${countLabel(found, 'song')} ready`,
              unsure > 0 && `${unsure} to check`,
              missing > 0 && `${missing} not found`,
            ]
              .filter(Boolean)
              .join(' · ')}
      </div>
      {matching && !error && (
        <progress
          aria-label="Songs matched"
          className="mt-3 h-2 w-full accent-accent"
          max={songs.length}
          value={done}
        />
      )}
      {error && <LoadError message={error} onRetry={() => setAttempt((count) => count + 1)} />}

      {groups.map((group) => {
        const groupRows = rows.slice(start, (start += group.songs.length));
        return (
          <section key={group.id} className="mt-10">
            {group.heading && <h2 className="mb-3 font-display text-3xl font-semibold">{group.heading}</h2>}
            <ol className="divide-y divide-line border-y border-line">
              {groupRows.map((row) => (
                <SongRow
                  key={row.index}
                  {...row}
                  locked={locked}
                  onChoose={(track) => setChoices((current) => ({ ...current, [row.index]: track }))}
                  onToggle={() => toggle(row.index)}
                />
              ))}
            </ol>
          </section>
        );
      })}

      {children(picks, !matching)}
    </>
  );
}
