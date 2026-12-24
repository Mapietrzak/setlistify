import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Header } from '../../app/Layout';
import { buttonStyles } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { finishLogin } from '../../lib/spotify/auth';

// A login code only works once, but React runs effects twice in development. Share one attempt per code.
let attempt: { query: string; result: Promise<void> } | undefined;

function finishOnce(query: string): Promise<void> {
  if (attempt?.query !== query) attempt = { query, result: finishLogin(new URLSearchParams(query)) };
  return attempt.result;
}

/** Where Spotify sends the user after they approve or cancel the login. */
export function SpotifyCallback() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    finishOnce(window.location.search).then(
      () => active && navigate('/setup', { replace: true }),
      (reason: unknown) => active && setError(errorMessage(reason)),
    );
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="font-display text-5xl font-bold uppercase">
          {error ? "Spotify didn't connect" : 'Connecting Spotify…'}
        </h1>
        {error && (
          <>
            <p role="alert" className="mt-4 mb-8 max-w-xl text-lg text-ink-muted">
              {error}
            </p>
            <Link to="/setup" replace className={buttonStyles.primary}>
              Back to setup
            </Link>
          </>
        )}
      </main>
    </>
  );
}
