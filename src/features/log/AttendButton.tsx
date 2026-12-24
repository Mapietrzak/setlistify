import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { localIsoDate } from '../../lib/setlistfm/client';
import type { Show } from '../../lib/setlistfm/parse';
import { removeNight, saveNights } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';

/** "I was there": adds a show, and the other acts ticked on its page, to the user's log. */
export function AttendButton({ show, others }: { show: Show; others: string[] }) {
  const { nights } = useShowLog();
  const [error, setError] = useState('');
  const year = show.date.slice(0, 4);
  const isMain = nights.some((night) => night.id === show.id);
  const isLogged = isMain || nights.some((night) => night.others.includes(show.id));

  function change(action: () => void) {
    setError('');
    try {
      action();
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  if (show.date > localIsoDate()) return null;
  return (
    <>
      {isLogged ? (
        <p>
          <span className="text-success">✓ You were there.</span>{' '}
          <Link to={`/log/${year}`} className="text-accent underline underline-offset-3 hover:text-ink">
            See your {year} shows
          </Link>
          {isMain && (
            <button
              type="button"
              className="ml-4 cursor-pointer text-ink-muted underline underline-offset-3 hover:text-ink"
              onClick={() => change(() => removeNight(show.id))}
            >
              Undo
            </button>
          )}
        </p>
      ) : (
        <Button variant="quiet" onClick={() => change(() => saveNights([{ id: show.id, date: show.date, others }]))}>
          I was there
        </Button>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </>
  );
}
