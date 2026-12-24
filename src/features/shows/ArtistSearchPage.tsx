import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { Button, TextField } from '../../components/ui';
import { searchArtists } from '../../lib/setlistfm/client';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from './Status';

const FIRST_RESULTS = 8;

export function ArtistSearchPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q')?.trim() ?? '';

  return (
    <Page title="Find a show">
      <form
        key={`form ${query}`}
        role="search"
        className="mt-8 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const artist = String(new FormData(event.currentTarget).get('artist')).trim();
          if (artist) setParams({ q: artist });
        }}
      >
        <div className="min-w-60 flex-1">
          <TextField label="Artist or band" name="artist" type="search" defaultValue={query} autoFocus={!query} />
        </div>
        <Button type="submit">Search</Button>
      </form>
      {query && <Results key={`results ${query}`} query={query} />}
    </Page>
  );
}

function Results({ query }: { query: string }) {
  const { data: artists, error, retry } = useAsync(query, () => searchArtists(query));
  const [showAll, setShowAll] = useState(false);

  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!artists) return <Loading>Searching setlist.fm…</Loading>;
  if (artists.length === 0) {
    return (
      <p className="mt-10 text-lg text-ink-muted">No artists found for "{query}". Check the spelling and try again.</p>
    );
  }

  const visible = showAll ? artists : artists.slice(0, FIRST_RESULTS);
  return (
    <>
      <ul className="mt-10 divide-y divide-line border-y border-line">
        {visible.map((artist) => (
          <li key={artist.mbid}>
            <Link to={`/artist/${artist.mbid}`} className="block px-2 py-4 hover:bg-white/6">
              <span className="font-display text-2xl font-semibold">{artist.name}</span>
              {artist.disambiguation && <span className="block text-ink-muted">{artist.disambiguation}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {visible.length < artists.length && (
        <Button variant="quiet" className="mt-6" onClick={() => setShowAll(true)}>
          Show {artists.length - visible.length} more
        </Button>
      )}
    </>
  );
}
