import { Link, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { getOtherPerformers, getShow } from '../../lib/setlistfm/client';
import { useAsync } from '../../lib/useAsync';
import { ArtistSearch } from '../shows/ArtistSearch';
import { LoadError, Loading } from '../shows/Status';

/** Pick an act that played but isn't listed on setlist.fm for that night. */
export function AddActPage() {
  const { id = '' } = useParams();
  const [query] = useSearchParams();
  const chosen = query.get('with') ?? '';
  const { data, error, retry } = useAsync(id, async () => {
    const show = await getShow(id);
    return { show, others: await getOtherPerformers(show) };
  });

  return (
    <Page title="Who else played?">
      <p className="mt-4">
        <Link to={`/show/${id}?with=${chosen}`} className="text-accent underline underline-offset-3">
          Back to the show
        </Link>
      </p>
      {error && <LoadError message={error} onRetry={retry} />}
      {!data && !error && <Loading>Getting the show…</Loading>}
      {data && (
        <ArtistSearch
          linkTo={({ mbid }) => {
            // They may be listed after all, just not ticked.
            const listed = [data.show, ...data.others].find((show) => show.artist.mbid === mbid);
            return `/show/${id}/fill?${listed ? `act=${listed.id}` : `artist=${mbid}`}&with=${chosen}`;
          }}
        />
      )}
    </Page>
  );
}
