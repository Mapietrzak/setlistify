import { Link, Outlet } from 'react-router';
import { Page } from '../../app/Layout';
import { buttonStyles } from '../../components/ui';
import { useSettings } from '../../lib/storage/useSettings';

/** Looking up shows only needs a setlist.fm key, so ask for that and nothing else. */
export function RequireKey() {
  const { setlistfmKey } = useSettings();
  if (setlistfmKey) return <Outlet />;
  return (
    <Page title="First, your key">
      <p className="mt-4 mb-8 max-w-xl text-lg text-ink-muted">
        Looking up shows needs your own setlist.fm key. It's free, and you only add it once.
      </p>
      <Link to="/setup" className={buttonStyles.primary}>
        Go to setup
      </Link>
    </Page>
  );
}
