import { Page } from '../../app/Layout';
import { ArtistSearch } from '../shows/ArtistSearch';

export function ReadySearchPage() {
  return (
    <Page title="Get ready for a show">
      <p className="mt-4 max-w-xl text-lg text-ink-muted">
        Who are you seeing? You'll get a playlist of what they'll probably play, based on their latest shows.
      </p>
      <ArtistSearch linkTo={(artist) => `/ready/${artist.mbid}`} />
    </Page>
  );
}
