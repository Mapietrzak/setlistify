import type { ChangeEvent } from 'react';
import { useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { exportKeys, forgetSettings, parseExportedKeys, updateSettings } from '../../lib/storage/settings';
import { useSettings } from '../../lib/storage/useSettings';

/** Controls for the keys stored in this browser. */
export function SavedKeys() {
  const { remember, spotifyClientId, setlistfmKey } = useSettings();
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const hasKeys = Boolean(spotifyClientId || setlistfmKey);

  function download() {
    const url = URL.createObjectURL(new Blob([exportKeys()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'setlistify-keys.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Keys exported. Keep that file private.');
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const keys = parseExportedKeys(await file.text());
      // A blank in the file shouldn't erase a key that's already here.
      updateSettings({
        spotifyClientId: keys.spotifyClientId || spotifyClientId,
        setlistfmKey: keys.setlistfmKey || setlistfmKey,
      });
      setMessage('Keys imported.');
    } catch (reason) {
      setMessage(errorMessage(reason));
    }
  }

  function forget() {
    if (!window.confirm('Remove your keys and Spotify login from this browser?')) return;
    forgetSettings();
    setMessage('Your keys were removed from this browser.');
  }

  return (
    <section className="mt-10 border-t border-line pt-8">
      <h2 className="font-display text-2xl font-semibold">Your keys on this device</h2>
      <label className="mt-4 flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-accent"
          checked={remember}
          onChange={(event) => updateSettings({ remember: event.target.checked })}
        />
        <span>
          Remember on this device
          <span className="block text-sm text-ink-muted">
            Turn this off on a shared computer. Your keys are then removed when you close the tab.
          </span>
        </span>
      </label>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button variant="quiet" onClick={download} disabled={!hasKeys}>
          Export keys
        </Button>
        <Button variant="quiet" onClick={() => fileInput.current?.click()}>
          Import keys
        </Button>
        <Button variant="quiet" onClick={forget} disabled={!hasKeys}>
          Forget my keys
        </Button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
      </div>
      <p role="status" className="mt-4 min-h-6 text-ink-muted">
        {message}
      </p>
    </section>
  );
}
