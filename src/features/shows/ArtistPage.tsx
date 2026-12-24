import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { Button, TextField } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { countLabel, formatDate, placeName } from '../../lib/format';
import type { ShowFilters, ShowPage } from '../../lib/setlistfm/client';
import { getArtist, getShows } from '../../lib/setlistfm/client';
import type { Show } from '../../lib/setlistfm/parse';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from './Status';

export function ArtistPage() {
  const { mbid = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const filters = { year: params.get('year') ?? '', city: params.get('city') ?? '' };
  const filterKey = `${mbid}|${filters.year}|${filters.city}`;
  const artist = useAsync(mbid, () => getArtist(mbid));

  if (artist.error) {
    return (
      <Page>
        <LoadError message={artist.error} onRetry={artist.retry} />
      </Page>
    );
  }

  return (
    <Page title={artist.data?.name ?? 'Loading…'}>
      {artist.data?.disambiguation && <p className="mt-2 text-lg text-ink-muted">{artist.data.disambiguation}</p>}
      <form
        key={`form ${filterKey}`}
        className="mt-8 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const next = { year: String(form.get('year')).trim(), city: String(form.get('city')).trim() };
          setParams(Object.entries(next).filter(([, value]) => value));
        }}
      >
        <div className="w-28">
          <TextField
            label="Year"
            name="year"
            inputMode="numeric"
            pattern="[0-9]{4}"
            title="Four digits, such as 2023"
            maxLength={4}
            defaultValue={filters.year}
          />
        </div>
        <div className="min-w-40 flex-1">
          <TextField label="City" name="city" defaultValue={filters.city} />
        </div>
        <Button type="submit" variant="quiet">
          Filter
        </Button>
        {(filters.year || filters.city) && (
          <Button variant="quiet" onClick={() => setParams({})}>
            Clear
          </Button>
        )}
      </form>
      <ShowList key={`shows ${filterKey}`} mbid={mbid} filters={filters} />
    </Page>
  );
}

function ShowList({ mbid, filters }: { mbid: string; filters: ShowFilters }) {
  const first = useAsync('first', () => getShows(mbid, filters));
  const [more, setMore] = useState<ShowPage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (first.error) return <LoadError message={first.error} onRetry={first.retry} />;
  if (!first.data) return <Loading>Finding shows…</Loading>;

  const pages = [first.data, ...more];
  const shows = pages.flatMap((page) => page.shows);
  const nextPage = pages.at(-1)!.nextPage;

  async function loadMore(page: number) {
    setBusy(true);
    setError('');
    try {
      const result = await getShows(mbid, filters, page);
      setMore((loaded) => [...loaded, result]);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {shows.length === 0 && (
        <p className="mt-10 text-lg text-ink-muted">
          {nextPage ? 'No setlists in the latest shows. Older ones may have them.' : 'No shows with a setlist found.'}
        </p>
      )}
      <ul className="mt-10 space-y-4">
        {shows.map((show) => (
          <li key={show.id}>
            <TicketStub show={show} />
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-6 text-danger">
          {error}
        </p>
      )}
      {nextPage && (
        <Button variant="quiet" className="mt-6" disabled={busy} onClick={() => void loadMore(nextPage)}>
          {busy ? 'Loading…' : 'Load older shows'}
        </Button>
      )}
    </>
  );
}

function TicketStub({ show }: { show: Show }) {
  return (
    <Link
      to={`/show/${show.id}`}
      className="group flex overflow-hidden rounded-lg border border-line bg-stage/70 hover:border-accent"
    >
      <span className="flex w-24 shrink-0 flex-col items-center justify-center border-r-2 border-dashed border-line py-4 font-display uppercase">
        <span className="text-lg leading-none text-accent">{formatDate(show.date, { month: 'short' })}</span>
        <span className="text-4xl leading-tight font-bold">{formatDate(show.date, { day: 'numeric' })}</span>
        <span className="leading-none text-ink-muted">{show.date.slice(0, 4)}</span>
      </span>
      <span className="min-w-0 flex-1 px-5 py-4">
        <span className="block font-display text-2xl leading-tight font-semibold group-hover:text-accent">
          {show.venue.name}
        </span>
        <span className="block text-ink-muted">{placeName(show.venue)}</span>
        <span className="mt-1 block text-sm text-ink-muted">
          {[show.tour, countLabel(show.songCount, 'song')].filter(Boolean).join(' · ')}
        </span>
      </span>
    </Link>
  );
}
