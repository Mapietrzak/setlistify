import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonStyles } from '../../components/ui';
import { useSettings } from '../../lib/storage/useSettings';

export function RequireSpotify({ children }: { children: ReactNode }) {
  const { spotify } = useSettings();
  if (spotify) return children;
  return (
    <div className="mt-8">
      <p className="mb-6 max-w-xl text-lg text-ink-muted">
        Connect Spotify first, so Setlistify can find the songs and save the playlist to your account.
      </p>
      <Link to="/setup" className={buttonStyles.primary}>
        Connect Spotify
      </Link>
    </div>
  );
}
