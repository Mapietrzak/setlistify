import type { ChangeEvent, FormEvent } from 'react';
import { useRef, useState } from 'react';
import { Button, TextField } from '../../components/ui';
import { downloadJson } from '../../lib/download';
import { errorMessage } from '../../lib/errors';
import { countLabel } from '../../lib/format';
import { getAttendedShows, localIsoDate } from '../../lib/setlistfm/client';
import { exportLog, getLog, importLog, loggedIds, saveNights } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';
import { groupIntoNights } from '../../lib/tracker/year';

/** Import from setlist.fm, and back up or restore the log. */
export function AddShows() {
  const { nights, plans } = useShowLog();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [backupMessage, setBackupMessage] = useState('');

  async function importAttended(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = String(new FormData(event.currentTarget).get('username')).trim();
    if (!username) return;
    setBusy(true);
    setImportError('');
    setImportMessage('');
    try {
      const shows = await getAttendedShows(username);
      const known = loggedIds(getLog().nights);
      const added = groupIntoNights(shows.filter((show) => !known.has(show.id)));
      saveNights(added);
      setImportMessage(
        added.length ? `Added ${countLabel(added.length, 'show')}.` : 'Those shows are all here already.',
      );
    } catch (reason) {
      setImportError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setBackupMessage(`Backup restored. ${countLabel(importLog(await file.text()), 'new show')} added.`);
    } catch (reason) {
      setBackupMessage(errorMessage(reason));
    }
  }

  return (
    <div className="mt-14 grid gap-10 border-t border-line pt-8 sm:grid-cols-2">
      <section>
        <h2 className="font-display text-2xl font-semibold">Import from setlist.fm</h2>
        <p className="mt-2 mb-4 text-ink-muted">Adds every show you've marked as attended there.</p>
        <form onSubmit={importAttended} className="space-y-4">
          <TextField label="setlist.fm username" name="username" error={importError} />
          <Button type="submit" variant="quiet" disabled={busy}>
            {busy ? 'Importing…' : 'Import shows'}
          </Button>
        </form>
        <p role="status" className="mt-3 min-h-6 text-ink-muted">
          {importMessage}
        </p>
      </section>
      <section>
        <h2 className="font-display text-2xl font-semibold">Back up your log</h2>
        <p className="mt-2 mb-4 text-ink-muted">
          Your log is saved only in this browser, and clearing its data deletes it. Safari can also clear it after a
          week without a visit.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="quiet"
            disabled={nights.length + plans.length === 0}
            onClick={() => {
              downloadJson(`setlistify-shows-${localIsoDate()}.json`, exportLog());
              setBackupMessage('Backup saved to your downloads.');
            }}
          >
            Download backup
          </Button>
          <Button variant="quiet" onClick={() => fileInput.current?.click()}>
            Restore backup
          </Button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={restore} />
        </div>
        <p role="status" className="mt-3 min-h-6 text-ink-muted">
          {backupMessage}
        </p>
      </section>
    </div>
  );
}
