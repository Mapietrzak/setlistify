import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Page } from '../../app/Layout';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { READ_PLAYLISTS, startLogin } from '../../lib/spotify/auth';
import { useSettings } from '../../lib/storage/useSettings';
import { RequireSpotify } from '../playlist/RequireSpotify';

/** Asks for permission to read playlists the first time they're needed. */
export function PlaylistAccess() {
  const { spotify, spotifyClientId } = useSettings();
  const { pathname, search } = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (spotify?.scopes?.includes(READ_PLAYLISTS)) return <Outlet />;

  async function allow() {
    setBusy(true);
    setError('');
    try {
      window.location.assign(
        await startLogin(spotifyClientId, { extraScope: READ_PLAYLISTS, returnTo: pathname + search }),
      );
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return (
    <Page title="Playlists">
      <RequireSpotify>
        <p className="mt-4 mb-8 max-w-xl text-lg text-ink-muted">
          Combine playlists or split one into several. Setlistify needs your permission to see your playlists first.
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
