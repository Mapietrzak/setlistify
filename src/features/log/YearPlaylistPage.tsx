import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Page } from '../../app/Layout';
import { formatDate } from '../../lib/format';
import type { Night } from '../../lib/storage/showLog';
import { getLog, recordSongs, startYearPlaylist } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';
import type { LoadedShows } from '../../lib/tracker/year';
import { newSongs } from '../../lib/tracker/year';
import { RequireSpotify } from '../playlist/RequireSpotify';
import { Review } from '../playlist/Review';
import { SaveForm } from '../playlist/SaveForm';
import { LoadError, Loading } from '../shows/Status';
import { useShows } from './useShows';

/** Review the year's new songs and add them to its playlist, creating it the first time. */
export function YearPlaylistPage() {
  const { year = '' } = useParams();
  const nights = useShowLog().nights.filter((night) => night.date.startsWith(`${year}-`));
  const { shows, errors, loading, retry } = useShows(nights);

  return (
    <Page title={`${year} setlists`}>
      <p className="mt-4">
        <Link to={`/log/${year}`} className="text-accent underline underline-offset-3">
          Back to your {year} shows
        </Link>
      </p>
      <RequireSpotify>
        {loading && <Loading>Getting your setlists…</Loading>}
        {!loading && errors.size > 0 && (
          <LoadError message="Some setlists didn't load, so their songs aren't below." onRetry={retry} />
        )}
        {!loading && <YearReview key={`${year} ${shows.size}`} year={year} nights={nights} shows={shows} />}
      </RequireSpotify>
    </Page>
  );
}

function YearReview({ year, nights, shows }: { year: string; nights: Night[]; shows: LoadedShows }) {
  // Fixed when the page opens. Saving marks songs as added, which would otherwise empty the list.
  const [before] = useState(() => getLog().playlists[year]);
  const [groups] = useState(() =>
    newSongs(nights, shows, before?.songs ?? {}).map(({ show, songs }) => ({
      id: show.id,
      heading: `${show.artist.name}, ${formatDate(show.date, { month: 'short', day: 'numeric' })}`,
      songs,
    })),
  );
  const [locked, setLocked] = useState(false);

  if (groups.length === 0) return <p className="mt-8 text-lg">There are no new songs to add.</p>;
  return (
    <Review groups={groups} locked={locked}>
      {(picks, ready) => {
        // Two songs can lead to the same track, such as a title spelled two ways.
        const inPlaylist = new Set(Object.values(before?.songs ?? {}));
        const uris = [...new Set(picks.flatMap(({ uri }) => uri ?? []))].filter((uri) => !inPlaylist.has(uri));
        const record = (done: typeof picks) =>
          recordSongs(year, Object.fromEntries(done.map(({ key, uri }) => [key, uri])));
        return (
          <SaveForm
            name={`${year} setlists`}
            description={[
              `Every song I heard live in ${year}.`,
              [...shows.values()].some((show) => show.filled) && 'Some setlists are estimated from nearby shows.',
              'Setlists from setlist.fm.',
            ]
              .filter(Boolean)
              .join(' ')}
            cover={{ title: `${year} setlists`, lines: ['Every song I heard live'] }}
            existing={before}
            uris={uris}
            ready={ready}
            onStart={() => setLocked(true)}
            onCreated={(playlist) => startYearPlaylist(year, playlist)}
            onAdded={(added) => record(picks.filter(({ uri }) => uri && added.includes(uri)))}
            onSaved={() => record(picks)}
          />
        );
      }}
    </Review>
  );
}
