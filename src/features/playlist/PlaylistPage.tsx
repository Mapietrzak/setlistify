import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { formatDate, placeName } from '../../lib/format';
import type { Show } from '../../lib/setlistfm/parse';
import { loadShow } from '../../lib/tracker/filled';
import { performedSongs } from '../../lib/tracker/year';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from '../shows/Status';
import { RequireSpotify } from './RequireSpotify';
import { Review } from './Review';
import { MAX_DESCRIPTION, SaveForm } from './SaveForm';

/** Match a show's songs to Spotify, let the user fix them, and save them as a playlist. */
export function PlaylistPage() {
  const { id = '' } = useParams();
  const [query] = useSearchParams();
  const ids = [id, ...(query.get('with')?.split(',') ?? [])].filter(Boolean);
  const { data: shows, error, retry } = useAsync(ids.join(), () => Promise.all(ids.map(loadShow)));

  return (
    <Page title="Make a playlist">
      <p className="mt-4">
        <Link to={`/show/${id}${query.size ? `?${query}` : ''}`} className="text-accent underline underline-offset-3">
          Back to the setlist
        </Link>
      </p>
      <RequireSpotify>
        {error && <LoadError message={error} onRetry={retry} />}
        {!shows && !error && <Loading>Getting the setlist…</Loading>}
        {shows && <ShowPlaylist key={ids.join()} shows={shows} />}
      </RequireSpotify>
    </Page>
  );
}

function ShowPlaylist({ shows }: { shows: Show[] }) {
  const [locked, setLocked] = useState(false);
  const groups = useMemo(
    () =>
      shows.map((show) => ({
        id: show.id,
        heading: shows.length > 1 ? show.artist.name : '',
        songs: performedSongs(show),
      })),
    [shows],
  );
  const show = shows[0]!;
  const date = formatDate(show.date);

  if (groups.every((group) => group.songs.length === 0)) {
    return <p className="mt-8 text-lg">This show has no songs listed yet.</p>;
  }
  return (
    <Review groups={groups} locked={locked}>
      {(picks, ready) => (
        <SaveForm
          name={`${show.artist.name} at ${show.venue.name}, ${date}`}
          description={describeShow(show, date)}
          cover={{ title: show.artist.name, lines: [show.venue.name, show.venue.city, date].filter(Boolean) }}
          uris={picks.flatMap(({ uri }) => uri ?? [])}
          ready={ready}
          onStart={() => setLocked(true)}
        />
      )}
    </Review>
  );
}

function describeShow(show: Show, date: string): string {
  const credit = show.filled
    ? ` Songs filled in from memory and nearby shows. Show details from setlist.fm: ${show.url}`
    : ` Setlist from setlist.fm: ${show.url}`;
  const about = `${show.artist.name} live at ${[show.venue.name, placeName(show.venue)].filter(Boolean).join(', ')}, ${date}.`;
  return about.slice(0, Math.max(0, MAX_DESCRIPTION - credit.length)) + credit;
}
