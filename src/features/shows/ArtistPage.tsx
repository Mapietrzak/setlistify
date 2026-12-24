import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { Button, buttonStyles, TextField } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import type { ShowFilters, ShowPage } from '../../lib/setlistfm/client';
import { getArtist, getShows } from '../../lib/setlistfm/client';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from './Status';
import { TicketStub } from './TicketStub';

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
      <Link key="ready" to={`/ready/${mbid}`} className={`mt-6 ${buttonStyles.primary}`}>
        Get ready for a show
      </Link>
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
          {nextPage ? 'Only upcoming shows so far. Load more for past ones.' : 'No past shows found.'}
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
