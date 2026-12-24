import type { FormEvent } from 'react';
import { useState } from 'react';
import { Button, TextField } from '../../components/ui';
import { errorMessage, UserError } from '../../lib/errors';
import { formatDate, placeName } from '../../lib/format';
import { getShow, localIsoDate } from '../../lib/setlistfm/client';
import type { Artist, Show } from '../../lib/setlistfm/parse';
import { setlistIdFrom } from '../../lib/setlistfm/parse';
import type { Plan } from '../../lib/storage/showLog';
import { removePlan, savePlan } from '../../lib/storage/showLog';

interface PlanPanelProps {
  artist: Artist;
  plan: Plan | undefined;
  /** Upcoming shows the search knows about, only those a couple of days away. */
  upcoming: Show[];
  openers: string[];
}

/** Mark the show the user is going to. */
export function PlanPanel({ artist, plan, upcoming, openers }: PlanPanelProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function add(details: Pick<Plan, 'id' | 'date' | 'place'>) {
    setError('');
    try {
      savePlan({ ...details, artist, openers });
      setOpen(false);
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  function addShow(show: Show) {
    add({ id: show.id, date: show.date, place: [show.venue.name, placeName(show.venue)].filter(Boolean).join(', ') });
  }

  async function addLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const link = String(new FormData(event.currentTarget).get('link'));
    setBusy(true);
    setError('');
    try {
      const id = setlistIdFrom(link);
      if (!id)
        throw new UserError("That isn't a link to a show on setlist.fm. Open the show there and copy its address.");
      const show = await getShow(id);
      if (show.artist.mbid !== artist.mbid) {
        throw new UserError(`That link is for a ${show.artist.name} show, not ${artist.name}.`);
      }
      if (show.date < localIsoDate()) throw new UserError(`That show was on ${formatDate(show.date)}.`);
      addShow(show);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  function addDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = String(form.get('date'));
    add({ id: `plan-${artist.mbid}-${date}`, date, place: String(form.get('place')).trim() });
  }

  if (plan) {
    return (
      <section className="mt-6 rounded-xl border border-line bg-stage/70 p-5">
        <p className="text-lg">
          <span className="text-success">✓ You're going.</span>{' '}
          {[plan.place, formatDate(plan.date, { dateStyle: 'full' })].filter(Boolean).join(', ')}
        </p>
        <button
          type="button"
          className="mt-2 cursor-pointer text-sm text-ink-muted underline underline-offset-3 hover:text-ink"
          onClick={() => removePlan(plan.id)}
        >
          Not going any more
        </button>
      </section>
    );
  }

  return (
    <section className="mt-6 rounded-xl border border-line bg-stage/70 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg">Got tickets? Add your show and it'll be waiting in My shows.</p>
        <Button variant="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Close' : "I'm going to a show"}
        </Button>
      </div>
      {open && (
        <div className="mt-5 space-y-6 border-t border-line pt-5">
          {upcoming.length > 0 && (
            <ul className="space-y-2">
              {upcoming.map((show) => (
                <li key={show.id}>
                  <Button variant="quiet" className="w-full justify-start text-left" onClick={() => addShow(show)}>
                    {formatDate(show.date)}, {show.venue.name}, {placeName(show.venue)}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={addLink} className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <TextField
                label="Paste the show's setlist.fm link"
                name="link"
                inputMode="url"
                placeholder="https://www.setlist.fm/setlist/…"
              />
            </div>
            <Button type="submit" variant="quiet" disabled={busy}>
              {busy ? 'Finding it…' : 'Add show'}
            </Button>
          </form>
          <form onSubmit={addDetails} className="flex flex-wrap items-end gap-3">
            <div className="w-44">
              <TextField label="Or enter the date" name="date" type="date" min={localIsoDate()} required />
            </div>
            <div className="min-w-48 flex-1">
              <TextField label="Venue" name="place" prose maxLength={100} />
            </div>
            <Button type="submit" variant="quiet">
              Add date
            </Button>
          </form>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
