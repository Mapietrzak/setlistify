import { useCallback, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import type { SongRow } from '../../components/SongChecklist';
import { Button } from '../../components/ui';
import { countLabel, formatDate } from '../../lib/format';
import { getArtist, getOtherPerformers, getRecentShows, getShow, localIsoDate } from '../../lib/setlistfm/client';
import type { Artist, Show } from '../../lib/setlistfm/parse';
import type { Plan } from '../../lib/storage/showLog';
import { savePlan } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';
import { forecastSetlist } from '../../lib/tracker/estimate';
import { useAsync } from '../../lib/useAsync';
import { RequireSpotify } from '../playlist/RequireSpotify';
import type { ReviewGroup } from '../playlist/Review';
import { Review } from '../playlist/Review';
import { MAX_DESCRIPTION, SaveForm } from '../playlist/SaveForm';
import { ArtistSearch } from '../shows/ArtistSearch';
import { LoadError, Loading } from '../shows/Status';
import { Forecast } from './Forecast';
import { PlanPanel } from './PlanPanel';

interface Act {
  artist: Artist;
  past: Show[];
  upcoming: Show[];
}

async function loadAct(mbid: string): Promise<Act> {
  const artist = await getArtist(mbid);
  return { artist, ...(await getRecentShows(mbid)) };
}

/** Get ready for a show: a playlist of what an artist, and the openers, will probably play. */
export function ReadyPage() {
  const { mbid = '' } = useParams();
  const { data: act, error, retry } = useAsync(mbid, () => loadAct(mbid));
  return (
    <Page title={act ? `Get ready for ${act.artist.name}` : undefined}>
      {error && <LoadError message={error} onRetry={retry} />}
      {!act && !error && <Loading>Looking at their latest shows…</Loading>}
      {act && <Ready key={mbid} act={act} />}
    </Page>
  );
}

function Ready({ act }: { act: Act }) {
  const { artist, past, upcoming } = act;
  const [query, setQuery] = useSearchParams();
  const plan = useShowLog().plans.find((item) => item.artist.mbid === artist.mbid && item.date >= localIsoDate());
  const tour = useTour(plan, upcoming);
  // Kept in the address like the acts on a show's page, and in the plan if there is one.
  const openers = query.get('with')?.split(',').filter(Boolean) ?? plan?.openers ?? [];
  const [songs, setSongs] = useState<Record<string, { artist: Artist; songs: SongRow[] }>>({});
  const [review, setReview] = useState<ReviewGroup[] | null>(null);
  const [adding, setAdding] = useState(false);

  const report = useCallback((from: Artist, ticked: SongRow[]) => {
    setSongs((current) => ({ ...current, [from.mbid]: { artist: from, songs: ticked } }));
  }, []);

  function changeOpeners(next: string[]) {
    setAdding(false);
    setQuery({ with: next.join() }, { replace: true, preventScrollReset: true });
    if (plan) savePlan({ ...plan, openers: next });
  }

  const withOpener = (id: string) => [...new Set([...openers, id])].filter((other) => other !== artist.mbid);

  const groups = [artist.mbid, ...openers].flatMap((id): ReviewGroup[] => {
    const chosen = songs[id];
    if (!chosen?.songs.length) return [];
    const performer = chosen.artist.name;
    return [
      {
        id,
        heading: performer,
        songs: chosen.songs.map(({ key, title, coverOf, sure }) => ({
          key,
          title,
          coverOf,
          performer,
          estimated: !sure,
        })),
      },
    ];
  });
  const total = groups.reduce((sum, group) => sum + group.songs.length, 0);

  return (
    <>
      {review && <ReadyPlaylist artist={artist} plan={plan} groups={review} onBack={() => setReview(null)} />}
      {/* Hidden rather than removed, so going back keeps every tick. */}
      <div hidden={review !== null}>
        <PlanPanel artist={artist} plan={plan} upcoming={upcoming} openers={openers} />

        <section className="mt-10">
          <h2 className="font-display text-3xl font-semibold">What they'll probably play</h2>
          {/* Start over if the show's tour turns out to need a different forecast. */}
          <Forecast
            key={forecastKey(past, tour)}
            artist={artist}
            shows={past}
            tour={tour}
            onChange={(ticked) => report(artist, ticked)}
          />
        </section>

        {openers.map((id) => (
          <Opener
            key={id}
            mbid={id}
            onChange={report}
            onRemove={() => changeOpeners(openers.filter((other) => other !== id))}
          />
        ))}

        <section className="mt-12">
          <h2 className="font-display text-3xl font-semibold">{openers.length > 0 ? 'Another opener?' : 'Openers'}</h2>
          <SuggestedOpeners
            key={plan?.id ?? 'latest'}
            // The night itself if it's near enough to look up, or else whoever joined them last.
            shows={[plan && upcoming.find((show) => show.id === plan.id), past[0]].filter((show) => show !== undefined)}
            added={openers}
            onAdd={(id) => changeOpeners(withOpener(id))}
          />
          {adding || query.has('q') ? (
            <ArtistSearch
              linkTo={({ mbid }) => `?with=${withOpener(mbid).join()}`}
              onPick={({ mbid }) => {
                setAdding(false);
                if (plan) savePlan({ ...plan, openers: withOpener(mbid) });
              }}
            />
          ) : (
            <Button variant="quiet" className="mt-4" onClick={() => setAdding(true)}>
              Search for an opener
            </Button>
          )}
        </section>

        <Button
          className="mt-12"
          disabled={total === 0}
          onClick={() => {
            setReview(groups);
            window.scrollTo(0, 0);
          }}
        >
          Make a playlist with {countLabel(total, 'song')}
        </Button>
      </div>
    </>
  );
}

/** The tour the user's show is part of, if they've added it and setlist.fm knows. */
function useTour(plan: Plan | undefined, upcoming: Show[]): string {
  const listed = plan && !plan.id.startsWith('plan-') ? plan.id : '';
  // Only an extra, so a failure is the same as not knowing.
  const { data } = useAsync(listed, async () => {
    if (!listed) return '';
    return (upcoming.find((show) => show.id === listed) ?? (await getShow(listed))).tour;
  });
  return data ?? '';
}

function forecastKey(shows: Show[], tour: string): string {
  const { basis, unknownTour } = forecastSetlist(shows, tour);
  return [unknownTour, ...basis.map((show) => show.id)].join();
}

interface OpenerProps {
  mbid: string;
  onChange: (artist: Artist, songs: SongRow[]) => void;
  onRemove: () => void;
}

function Opener({ mbid, onChange, onRemove }: OpenerProps) {
  const { data: act, error, retry } = useAsync(mbid, () => loadAct(mbid));
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-3xl font-semibold">{act?.artist.name ?? 'Opener'}</h2>
        <button
          type="button"
          aria-label={`Remove ${act?.artist.name ?? 'this opener'}`}
          className="cursor-pointer text-sm text-ink-muted underline underline-offset-3 hover:text-ink"
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
      {error && <LoadError message={error} onRetry={retry} />}
      {!act && !error && <Loading>Looking at their latest shows…</Loading>}
      {act && <Forecast artist={act.artist} shows={act.past} onChange={(songs) => onChange(act.artist, songs)} />}
    </section>
  );
}

interface SuggestedOpenersProps {
  /** Shows to look at, in order, until one has other acts. */
  shows: Show[];
  added: string[];
  onAdd: (mbid: string) => void;
}

function SuggestedOpeners({ shows, added, onAdd }: SuggestedOpenersProps) {
  // Only a shortcut, so a failure just means no suggestions.
  const { data } = useAsync('openers', async () => {
    for (const show of shows) {
      const others = await getOtherPerformers(show).catch(() => []);
      if (others.length > 0) return { show, artists: others.map((other) => other.artist) };
    }
    return null;
  });
  const artists = data?.artists.filter(({ mbid }) => !added.includes(mbid)).slice(0, 6) ?? [];
  if (!data || artists.length === 0) return null;
  return (
    <div className="mt-2">
      <p className="text-lg text-ink-muted">
        {data.show.date >= localIsoDate() ? 'Listed for your show:' : `With them on ${formatDate(data.show.date)}:`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {artists.map(({ mbid, name }) => (
          <Button key={mbid} variant="quiet" onClick={() => onAdd(mbid)}>
            Add {name}
          </Button>
        ))}
      </div>
    </div>
  );
}

interface ReadyPlaylistProps {
  artist: Artist;
  plan: Plan | undefined;
  groups: ReviewGroup[];
  onBack: () => void;
}

function ReadyPlaylist({ artist, plan, groups, onBack }: ReadyPlaylistProps) {
  const [locked, setLocked] = useState(false);
  const where = plan ? [plan.place, formatDate(plan.date)].filter(Boolean) : [];
  const description = [
    `What ${artist.name} will probably play${where.length ? ` at ${where.join(', ')}` : ''}.`,
    'Based on recent setlists from setlist.fm.',
  ].join(' ');
  return (
    <>
      <button
        type="button"
        className="mt-4 cursor-pointer text-accent underline underline-offset-3 hover:text-ink"
        onClick={onBack}
      >
        Back to the forecast
      </button>
      <RequireSpotify>
        <Review groups={groups} locked={locked}>
          {(picks, ready) => (
            <SaveForm
              name={`Get ready for ${artist.name}`}
              description={description.slice(0, MAX_DESCRIPTION)}
              cover={{ title: artist.name, lines: ['Get ready', ...where] }}
              uris={picks.flatMap(({ uri }) => uri ?? [])}
              ready={ready}
              onStart={() => setLocked(true)}
            />
          )}
        </Review>
      </RequireSpotify>
    </>
  );
}
