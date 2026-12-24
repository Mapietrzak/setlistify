import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { Button, TextField } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { countLabel, formatDate } from '../../lib/format';
import { getArtist, getNearbyShows, getShow } from '../../lib/setlistfm/client';
import type { Show } from '../../lib/setlistfm/parse';
import type { FilledSet, FilledSong } from '../../lib/storage/showLog';
import { getLog, saveFilledSet, saveNights } from '../../lib/storage/showLog';
import type { Estimate } from '../../lib/tracker/estimate';
import { estimateSetlist } from '../../lib/tracker/estimate';
import { ownActId } from '../../lib/tracker/filled';
import { songKey } from '../../lib/tracker/year';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from '../shows/Status';

interface Target {
  /** The setlist being filled in. Its artist, date and tour are what matter here. */
  show: Show;
  act: FilledSet['act'];
  estimate: Estimate;
}

/**
 * Fill in songs setlist.fm doesn't have, starting from what the artist played at nearby shows.
 * The page belongs to a night's main show. `act` names another setlist from that night,
 * and `artist` an act that setlist.fm doesn't list there.
 */
export function FillPage() {
  const { id = '' } = useParams();
  const [query] = useSearchParams();
  const actId = query.get('act') || id;
  const artistId = query.get('artist') ?? '';
  const chosen = (query.get('with') ?? '').split(',').filter(Boolean);
  const { data, error, retry } = useAsync(`${id} ${actId} ${artistId}`, () => loadTarget(id, actId, artistId));

  return (
    <Page title="Fill in the songs">
      <p className="mt-4">
        <Link to={`/show/${id}?with=${chosen.join()}`} className="text-accent underline underline-offset-3">
          Back to the show
        </Link>
      </p>
      {error && <LoadError message={error} onRetry={retry} />}
      {!data && !error && <Loading>Looking at nearby shows…</Loading>}
      {data && <SongPicker key={data.show.id} nightId={id} chosen={chosen} target={data} />}
    </Page>
  );
}

async function loadTarget(nightId: string, actId: string, artistId: string): Promise<Target> {
  let show = await getShow(artistId ? nightId : actId);
  let act: FilledSet['act'];
  if (artistId) {
    const artist = await getArtist(artistId);
    act = { nightId, artist };
    show = { ...show, id: ownActId(nightId, artist), artist, tour: '' };
  }
  return { show, act, estimate: estimateSetlist(show, await getNearbyShows(show.artist.mbid, show.date)) };
}

interface Row extends FilledSong {
  key: string;
  ticked: boolean;
  /** How many nearby shows had it, or 0 for songs the user added. */
  playedAt: number;
}

function startingRows({ show, estimate }: Target): Row[] {
  const saved = getLog().sets[show.id]?.songs.map((song) => ({
    ...song,
    key: songKey({ ...song, performer: show.artist.name }),
  }));
  const rows = estimate.songs.map((song) => {
    const mine = saved?.find(({ key }) => key === song.key);
    return { ...song, sure: mine?.sure ?? false, ticked: saved ? Boolean(mine) : song.likely };
  });
  const known = new Set(rows.map(({ key }) => key));
  const extra = (saved ?? []).filter(({ key }) => !known.has(key));
  return [...rows, ...extra.map((song) => ({ ...song, ticked: true, playedAt: 0 }))];
}

function SongPicker({ nightId, chosen, target }: { nightId: string; chosen: string[]; target: Target }) {
  const { show, act, estimate } = target;
  const navigate = useNavigate();
  const [rows, setRows] = useState(() => startingRows(target));
  // Fixed when the page opens, so songs don't jump between lists as they're ticked.
  const [first, setFirst] = useState(() => new Set(rows.filter((row) => row.ticked).map(({ key }) => key)));
  const [error, setError] = useState('');
  const ticked = rows.filter((row) => row.ticked);
  const { basis } = estimate;

  function addSong(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get('title')).trim();
    if (!title) return;
    const song = { title, coverOf: null, sure: true };
    const key = songKey({ ...song, performer: show.artist.name });
    form.reset();
    if (rows.some((row) => row.key === key)) {
      // Typing a song that's already listed means the user remembers it.
      setRows(rows.map((row) => (row.key === key ? { ...row, ticked: true, sure: true } : row)));
    } else {
      setFirst(new Set(first).add(key));
      setRows([...rows, { ...song, key, ticked: true, playedAt: 0 }]);
    }
  }

  function save() {
    try {
      const songs = ticked.map(({ title, coverOf, sure }) => ({ title, coverOf, sure }));
      saveFilledSet(show.id, { songs, ...(act && { act }) });
      const others = show.id === nightId ? chosen : [...new Set([...chosen, show.id])];
      const night = getLog().nights.find((item) => item.id === nightId);
      if (night) saveNights([{ ...night, others: [...new Set([...night.others, ...others])] }]);
      void navigate(`/show/${nightId}?with=${others.join()}`);
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  function songList(listed: Row[]) {
    return (
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {listed.map((row) => (
          <li key={row.key}>
            <label className="flex cursor-pointer items-center gap-4 px-2 py-2.5 hover:bg-white/6">
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-accent"
                checked={row.ticked}
                onChange={() =>
                  setRows(rows.map((item) => (item.key === row.key ? { ...item, ticked: !item.ticked } : item)))
                }
              />
              <span className="min-w-0 flex-1 wrap-break-word">
                {row.title} {row.coverOf && <span className="text-sm text-ink-muted">by {row.coverOf}</span>}
              </span>
              <span className="shrink-0 text-sm text-ink-muted">
                {row.playedAt > 0 ? `${row.playedAt} of ${basis.length} shows` : 'added by you'}
              </span>
            </label>
          </li>
        ))}
      </ul>
    );
  }

  const top = rows.filter(({ key }) => first.has(key));
  const rest = rows.filter(({ key }) => !first.has(key));
  return (
    <>
      <p className="mt-6 font-display text-3xl font-semibold">{show.artist.name}</p>
      <p className="text-ink-muted">
        {show.venue.name}, {formatDate(show.date)}
      </p>
      <p className="mt-4 max-w-2xl text-lg">
        {basis.length > 0
          ? `This is a guess from the closest ${basis.length === 1 ? 'show' : `${basis.length} shows`} with a setlist, ${dateRange(basis)}. Untick anything you know wasn't played.`
          : 'There are no setlists from around this date to go on. Add the songs you remember.'}
      </p>
      {top.length > 0 && songList(top)}
      {rest.length > 0 && (
        <>
          <h2 className="mt-8 font-display text-2xl font-semibold">Played at some shows</h2>
          {songList(rest)}
        </>
      )}

      <form onSubmit={addSong} className="mt-8 flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1">
          <TextField label="Add a song you remember" name="title" prose />
        </div>
        <Button type="submit" variant="quiet">
          Add song
        </Button>
      </form>

      {error && (
        <p role="alert" className="mt-6 text-danger">
          {error}
        </p>
      )}
      <Button className="mt-8" disabled={ticked.length === 0} onClick={save}>
        Save {countLabel(ticked.length, 'song')}
      </Button>
    </>
  );
}

function dateRange(shows: Show[]): string {
  const [first, last] = [formatDate(shows[0]!.date), formatDate(shows.at(-1)!.date)];
  return first === last ? first : `${first} to ${last}`;
}
