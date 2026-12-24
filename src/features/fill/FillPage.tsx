import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import type { SongRow } from '../../components/SongChecklist';
import { AddSongForm, addRow, SongChecklist, toggleRow } from '../../components/SongChecklist';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { countLabel, dateRange, formatDate } from '../../lib/format';
import { getArtist, getNearbyShows, getShow } from '../../lib/setlistfm/client';
import type { Show } from '../../lib/setlistfm/parse';
import type { FilledSet } from '../../lib/storage/showLog';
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

function startingRows({ show, estimate }: Target): SongRow[] {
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

  function addSong(title: string) {
    const next = addRow(rows, title, show.artist.name);
    if (next.length > rows.length) setFirst(new Set(first).add(next.at(-1)!.key));
    setRows(next);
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

  const toggle = (key: string) => setRows(toggleRow(rows, key));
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
          ? `This is a guess from the closest ${basis.length === 1 ? 'show' : `${basis.length} shows`} with a setlist, ${dateRange(basis[0]!.date, basis.at(-1)!.date)}. Untick anything you know wasn't played.`
          : 'There are no setlists from around this date to go on. Add the songs you remember.'}
      </p>
      {top.length > 0 && <SongChecklist rows={top} showCount={basis.length} onToggle={toggle} />}
      {rest.length > 0 && (
        <>
          <h2 className="mt-8 font-display text-2xl font-semibold">Played at some shows</h2>
          <SongChecklist rows={rest} showCount={basis.length} onToggle={toggle} />
        </>
      )}

      <AddSongForm label="Add a song you remember" onAdd={addSong} />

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
