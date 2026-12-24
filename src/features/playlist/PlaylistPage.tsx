import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { buttonStyles } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { countLabel } from '../../lib/format';
import type { Match, WantedSong } from '../../lib/matching/match';
import { matchSongs } from '../../lib/matching/match';
import { getShow } from '../../lib/setlistfm/client';
import type { Show } from '../../lib/setlistfm/parse';
import type { Track } from '../../lib/spotify/api';
import { searchTracks } from '../../lib/spotify/api';
import { useSettings } from '../../lib/storage/useSettings';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from '../shows/Status';
import { SaveForm } from './SaveForm';
import { SongRow } from './SongRow';

/** Match a show's songs to Spotify, let the user fix them, and save them as a playlist. */
export function PlaylistPage() {
  const { id = '' } = useParams();
  const [query] = useSearchParams();
  const { spotify } = useSettings();
  const ids = [id, ...(query.get('with')?.split(',') ?? [])].filter(Boolean);
  const { data: shows, error, retry } = useAsync(ids.join(), () => Promise.all(ids.map(getShow)));

  return (
    <Page title="Make a playlist">
      <p className="mt-4">
        <Link to={`/show/${id}${query.size ? `?${query}` : ''}`} className="text-accent underline underline-offset-3">
          Back to the setlist
        </Link>
      </p>
      {!spotify ? (
        <div className="mt-8">
          <p className="mb-6 max-w-xl text-lg text-ink-muted">
            Connect Spotify first, so Setlistify can find the songs and save the playlist to your account.
          </p>
          <Link to="/setup" className={buttonStyles.primary}>
            Connect Spotify
          </Link>
        </div>
      ) : (
        <>
          {error && <LoadError message={error} onRetry={retry} />}
          {!shows && !error && <Loading>Getting the setlist…</Loading>}
          {shows && <Review key={ids.join()} shows={shows} />}
        </>
      )}
    </Page>
  );
}

interface ReviewSong extends WantedSong {
  showId: string;
}

function Review({ shows }: { shows: Show[] }) {
  const songs = useMemo(() => shows.flatMap(performedSongs), [shows]);
  const [matches, setMatches] = useState<Record<number, Match>>({});
  const [choices, setChoices] = useState<Record<number, Track>>({});
  const [leftOut, setLeftOut] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [locked, setLocked] = useState(false);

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
  const missing = wanted.filter((row) => row.match && !row.track).length;
  const unsure = wanted.filter((row) => row.track && !row.sure).length;
  const uris = wanted.flatMap((row) => row.track?.uri ?? []);

  function toggle(index: number) {
    setLeftOut((current) => {
      const next = new Set(current);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }

  if (songs.length === 0) return <p className="mt-8 text-lg">This show has no songs listed yet.</p>;

  return (
    <>
      <div role="status" className="mt-8 text-lg">
        {matching
          ? !error && `Finding songs on Spotify… ${done} of ${songs.length}`
          : [
              `${countLabel(uris.length, 'song')} ready`,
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

      {shows.map((show) => (
        <section key={show.id} className="mt-10">
          {shows.length > 1 && <h2 className="mb-3 font-display text-3xl font-semibold">{show.artist.name}</h2>}
          <ol className="divide-y divide-line border-y border-line">
            {rows
              .filter((row) => row.song.showId === show.id)
              .map((row) => (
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
      ))}

      <SaveForm show={shows[0]!} uris={uris} ready={!matching} onStart={() => setLocked(true)} />
    </>
  );
}

function performedSongs(show: Show): ReviewSong[] {
  return show.sets
    .flatMap((set) => set.songs)
    .filter((song) => !song.tape)
    .map(({ title, coverOf }) => ({ title, coverOf, performer: show.artist.name, showId: show.id }));
}
