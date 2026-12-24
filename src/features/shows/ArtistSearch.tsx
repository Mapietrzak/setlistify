import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, TextField } from '../../components/ui';
import { suggestArtists } from '../../lib/musicbrainz/suggest';
import { searchArtists } from '../../lib/setlistfm/client';
import type { Artist } from '../../lib/setlistfm/parse';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from './Status';

const FIRST_RESULTS = 8;

type LinkTo = (artist: Artist) => string;

interface PickProps {
  linkTo: LinkTo;
  /** Also called when a result is clicked. */
  onPick?: (artist: Artist) => void;
}

/** Search for an artist. The search is kept in the address as `q`, and `linkTo` says where each result goes. */
export function ArtistSearch(pick: PickProps) {
  const [params, setParams] = useSearchParams();
  const query = params.get('q')?.trim() ?? '';

  return (
    <>
      <form
        key={`form ${query}`}
        role="search"
        className="mt-8 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const artist = String(new FormData(event.currentTarget).get('artist')).trim();
          if (artist) setParams({ ...Object.fromEntries(params), q: artist });
        }}
      >
        <div className="min-w-60 flex-1">
          <TextField label="Artist or band" name="artist" type="search" defaultValue={query} autoFocus={!query} />
        </div>
        <Button type="submit">Search</Button>
      </form>
      {query && <Results key={`results ${query}`} query={query} {...pick} />}
    </>
  );
}

function Results({ query, ...pick }: PickProps & { query: string }) {
  const { data: artists, error, retry } = useAsync(query, () => searchArtists(query));
  const [showAll, setShowAll] = useState(false);

  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!artists) return <Loading>Searching setlist.fm…</Loading>;
  if (artists.length === 0) return <NoResults query={query} {...pick} />;

  const visible = showAll ? artists : artists.slice(0, FIRST_RESULTS);
  return (
    <>
      <div className="mt-10">
        <ArtistList artists={visible} {...pick} />
      </div>
      {visible.length < artists.length && (
        <Button variant="quiet" className="mt-6" onClick={() => setShowAll(true)}>
          Show {artists.length - visible.length} more
        </Button>
      )}
    </>
  );
}

function NoResults({ query, ...pick }: PickProps & { query: string }) {
  const { data: suggestions } = useAsync(query, () => suggestArtists(query));

  return (
    <div className="mt-10">
      <p className="text-lg text-ink-muted">
        No artists found for "{query}". Check the spelling, or try just part of the name.
      </p>
      {!suggestions && <Loading>Checking for similar names…</Loading>}
      {suggestions && suggestions.length > 0 && (
        <>
          <h2 className="mt-8 font-display text-2xl font-semibold">Did you mean</h2>
          <ArtistList artists={suggestions} {...pick} />
        </>
      )}
    </div>
  );
}

function ArtistList({ artists, linkTo, onPick }: PickProps & { artists: Artist[] }) {
  return (
    <ul className="mt-4 divide-y divide-line border-y border-line">
      {artists.map((artist) => (
        <li key={artist.mbid}>
          <Link to={linkTo(artist)} onClick={() => onPick?.(artist)} className="block px-2 py-4 hover:bg-white/6">
            <span className="font-display text-2xl font-semibold">{artist.name}</span>
            {artist.disambiguation && <span className="block text-ink-muted">{artist.disambiguation}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
