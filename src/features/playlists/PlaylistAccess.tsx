import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Page } from '../../app/Layout';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { READ_LIKED_SONGS, READ_PLAYLISTS, startLogin } from '../../lib/spotify/auth';
import { LIKED_SONGS } from '../../lib/spotify/library';
import { useSettings } from '../../lib/storage/useSettings';
import { RequireSpotify } from '../playlist/RequireSpotify';

/** Asks for permission to read playlists, and liked songs, the first time each is needed. */
export function PlaylistAccess() {
  const { spotify, spotifyClientId } = useSettings();
  const { pathname, search } = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const usesLiked =
    pathname.startsWith(`/playlists/${LIKED_SONGS.id}/`) ||
    new URLSearchParams(search).get('ids')?.split(',').includes(LIKED_SONGS.id);
  const needed = usesLiked ? [READ_PLAYLISTS, READ_LIKED_SONGS] : [READ_PLAYLISTS];
  if (needed.every((scope) => spotify?.scopes?.includes(scope))) return <Outlet />;

  async function allow() {
    setBusy(true);
    setError('');
    try {
      window.location.assign(await startLogin(spotifyClientId, { extraScopes: needed, returnTo: pathname + search }));
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return (
    <Page title={usesLiked ? 'Liked songs' : 'Playlists'}>
      <RequireSpotify>
        <p className="mt-4 mb-8 max-w-xl text-lg text-ink-muted">
          {usesLiked
            ? 'Setlistify needs your permission to see your liked songs. This only lets it read them, not change them.'
            : 'Combine playlists or split one into several. Setlistify needs your permission to see your playlists first.'}{' '}
          They're only read while you use this page, and never stored.
        </p>
        <Button disabled={busy} onClick={allow}>
          {busy ? 'Opening Spotify…' : 'Allow on Spotify'}
        </Button>
        {error && (
          <p role="alert" className="mt-4 text-danger">
            {error}
          </p>
        )}
      </RequireSpotify>
    </Page>
  );
}
