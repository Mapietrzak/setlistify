import { Page } from '../../app/Layout';
import { ArtistSearch } from './ArtistSearch';

export function ArtistSearchPage() {
  return (
    <Page title="Find a show">
      <ArtistSearch linkTo={(artist) => `/artist/${artist.mbid}`} />
    </Page>
  );
}
