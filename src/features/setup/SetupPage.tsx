import type { ReactNode } from 'react';
import { useState } from 'react';
import { Header } from '../../app/Layout';
import { Button, ExternalLink, TextField } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { testSetlistfmKey } from '../../lib/setlistfm/testKey';
import { isClientId, redirectUri, startLogin } from '../../lib/spotify/auth';
import { updateSettings } from '../../lib/storage/settings';
import { useSettings } from '../../lib/storage/useSettings';
import { SavedKeys } from './SavedKeys';

export function SetupPage() {
  const settings = useSettings();
  const ready = Boolean(settings.spotify && settings.setlistfmKey);

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="font-display text-5xl font-bold uppercase sm:text-6xl">
          {ready ? "You're set up" : 'Set up your keys'}
        </h1>
        <p className="mt-4 max-w-xl text-lg text-ink-muted">
          {ready
            ? 'Spotify and setlist.fm are both connected.'
            : 'You only do this once. Setlistify uses your own free keys, so you need a Spotify Premium account and a setlist.fm account.'}
        </p>
        <ol className="mt-10 space-y-6">
          <Step number={1} title="Create a Spotify app" done={Boolean(settings.spotify)}>
            <CreateSpotifyApp />
          </Step>
          <Step number={2} title="Connect Spotify" done={Boolean(settings.spotify)}>
            {/* Remount when the saved ID changes, such as after an import. */}
            <ConnectSpotify key={settings.spotifyClientId} />
          </Step>
          <Step number={3} title="Add your setlist.fm key" done={Boolean(settings.setlistfmKey)}>
            <AddSetlistfmKey key={settings.setlistfmKey} />
          </Step>
        </ol>
        <SavedKeys />
      </main>
    </>
  );
}

function Step({ number, title, done, children }: { number: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <li className="rounded-xl border border-line bg-stage/70 p-6 sm:p-8">
      <h2 className="flex items-baseline gap-3 font-display text-3xl font-semibold">
        <span className={done ? 'text-success' : 'text-accent'}>
          {done ? '✓' : number}
          {done && <span className="sr-only"> Done:</span>}
        </span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </li>
  );
}

function CreateSpotifyApp() {
  const [copyLabel, setCopyLabel] = useState('Copy');
  const uri = redirectUri();

  async function copy() {
    try {
      await navigator.clipboard.writeText(uri);
      setCopyLabel('Copied');
    } catch {
      setCopyLabel('Select and copy it');
    }
  }

  return (
    <ol className="list-decimal space-y-3 pl-5 marker:text-ink-muted">
      <li>
        Open the <ExternalLink href="https://developer.spotify.com/dashboard/create">Spotify dashboard</ExternalLink> and
        log in.
      </li>
      <li>Give the app any name and description.</li>
      <li>
        Under <strong>Redirect URIs</strong>, add exactly this:
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <code className="rounded-lg border border-line bg-black/30 px-4 py-2.5 break-all select-all">{uri}</code>
          <Button variant="quiet" onClick={copy}>
            <span aria-live="polite">{copyLabel}</span>
          </Button>
        </div>
      </li>
      <li>
        Choose <strong>Web API</strong>, then save.
      </li>
    </ol>
  );
}

function ConnectSpotify() {
  const { spotify, spotifyClientId } = useSettings();
  const [clientId, setClientId] = useState(spotifyClientId);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function connect() {
    const id = clientId.trim();
    if (!isClientId(id)) {
      setError("That doesn't look like a client ID. It's 32 letters and numbers, shown in your app's settings.");
      return;
    }
    setBusy(true);
    try {
      window.location.assign(await startLogin(id));
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void connect();
      }}
    >
      {spotify && (
        <p>
          Connected as <strong>{spotify.accountName}</strong>.
        </p>
      )}
      <p className="text-ink-muted">
        Copy the <strong>Client ID</strong> from your app's settings. You don't need the client secret, so never paste it
        here.
      </p>
      <TextField
        label="Spotify client ID"
        value={clientId}
        error={error}
        onChange={(event) => {
          setClientId(event.target.value);
          setError(null);
        }}
      />
      <Button type="submit" variant={spotify ? 'quiet' : 'primary'} disabled={busy || !clientId.trim()}>
        {spotify ? 'Connect again' : 'Connect Spotify'}
      </Button>
      <details className="text-ink-muted">
        <summary className="cursor-pointer">Seeing an error on Spotify's page?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <strong>Redirect URI error:</strong> the address in step 1 must match your Spotify app exactly.
          </li>
          <li>
            <strong>Client ID error:</strong> come back here and check the ID.
          </li>
        </ul>
      </details>
    </form>
  );
}

function AddSetlistfmKey() {
  const { setlistfmKey } = useSettings();
  const [key, setKey] = useState(setlistfmKey);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const trimmed = key.trim();
    setBusy(true);
    setError(null);
    try {
      await testSetlistfmKey(trimmed);
      updateSettings({ setlistfmKey: trimmed });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {setlistfmKey && <p>Your key is saved.</p>}
      <p className="text-ink-muted">
        Log in to setlist.fm, <ExternalLink href="https://www.setlist.fm/settings/apps">apply for an API key</ExternalLink>
        , then paste it here. It's free for non-commercial use.
      </p>
      <TextField
        label="setlist.fm API key"
        value={key}
        error={error}
        onChange={(event) => {
          setKey(event.target.value);
          setError(null);
        }}
      />
      <Button type="submit" variant={setlistfmKey ? 'quiet' : 'primary'} disabled={busy || !key.trim()}>
        {busy ? 'Testing…' : 'Test and save'}
      </Button>
      <p className="text-sm text-ink-muted">
        setlist.fm doesn't accept requests from browsers, so your key passes through our server with each lookup. It isn't
        stored or logged there.
      </p>
    </form>
  );
}
