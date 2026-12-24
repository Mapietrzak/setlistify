import { Link, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { PaperSetlist, SetBreak, SetlistSong } from '../../components/PaperSetlist';
import { buttonStyles, ExternalLink } from '../../components/ui';
import { countLabel, formatDate, placeName } from '../../lib/format';
import { getOtherPerformers, getShow } from '../../lib/setlistfm/client';
import type { Show, SongSet } from '../../lib/setlistfm/parse';
import { saveNights } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';
import { useAsync } from '../../lib/useAsync';
import { AttendButton } from '../log/AttendButton';
import { LoadError, Loading } from './Status';

export function ShowPage() {
  const { id = '' } = useParams();
  const { data: show, error, retry } = useAsync(id, () => getShow(id));

  return (
    <Page title={show?.artist.name}>
      {error && <LoadError message={error} onRetry={retry} />}
      {!show && !error && <Loading>Getting the setlist…</Loading>}
      {show && <ShowDetails key={show.id} show={show} />}
    </Page>
  );
}

function ShowDetails({ show }: { show: Show }) {
  const others = useAsync('others', () => getOtherPerformers(show));
  // Kept in the address, so the choice survives going to the playlist page and back.
  const [query, setQuery] = useSearchParams();
  const logged = useShowLog().nights.find((night) => night.id === show.id);
  const included = new Set(query.get('with')?.split(',').filter(Boolean) ?? logged?.others);
  const chosen = others.data?.filter((other) => included.has(other.id)) ?? [];

  function toggle(id: string) {
    const next = new Set(included);
    if (!next.delete(id)) next.add(id);
    setQuery({ with: [...next].join() }, { replace: true, preventScrollReset: true });
    if (logged) saveNights([{ ...logged, others: [...next] }]);
  }

  return (
    <>
      <p className="mt-4 text-xl">
        {show.venue.name}, {placeName(show.venue)}
      </p>
      <p className="mt-1 text-lg text-ink-muted">
        {[formatDate(show.date, { dateStyle: 'full' }), show.tour, countLabel(show.songCount, 'song')]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className="mt-3">
        <Link to={`/artist/${show.artist.mbid}`} className="text-accent underline underline-offset-3 hover:text-ink">
          More {show.artist.name} shows
        </Link>
      </p>

      {others.error && <LoadError message={`Couldn't check who else played. ${others.error}`} onRetry={others.retry} />}
      {others.data && others.data.length > 0 && (
        <fieldset className="mt-8 rounded-xl border border-line bg-stage/70 px-6 pt-2 pb-5">
          <legend className="px-2 font-display text-xl font-semibold">Also played that night</legend>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {others.data.map((other) => (
              <label key={other.id} className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={included.has(other.id)}
                  onChange={() => toggle(other.id)}
                />
                <span>
                  {other.artist.name} <span className="text-ink-muted">({countLabel(other.songCount, 'song')})</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-4">
        {show.songCount > 0 && (
          <Link
            to={`/show/${show.id}/playlist${included.size ? `?with=${[...included].join()}` : ''}`}
            className={buttonStyles.primary}
          >
            Make a playlist
          </Link>
        )}
        <AttendButton show={show} others={[...included]} />
      </div>

      <div className="mt-14 flex flex-col items-center gap-14">
        <Setlist show={show} />
        {chosen.map((other) => (
          <Setlist key={other.id} show={other} />
        ))}
      </div>
    </>
  );
}

function Setlist({ show }: { show: Show }) {
  let position = 0;
  return (
    <div className="w-full max-w-sm">
      <PaperSetlist long title={show.artist.name} subtitle={`${show.venue.name}, ${formatDate(show.date)}`}>
        {show.songCount === 0 && <li>No songs listed yet</li>}
        {show.sets.flatMap((set, setIndex) => {
          const label = setLabel(set, setIndex);
          return [
            label && <SetBreak key={`set-${setIndex}`}>{label}</SetBreak>,
            ...set.songs.map((song, songIndex) => (
              <SetlistSong
                key={`${setIndex}-${songIndex}`}
                position={song.tape ? undefined : ++position}
                state={song.tape ? 'tape' : undefined}
                note={
                  [song.tape && 'played from tape', song.coverOf && `by ${song.coverOf}`].filter(Boolean).join(', ') ||
                  undefined
                }
              >
                {song.title}
              </SetlistSong>
            )),
          ];
        })}
      </PaperSetlist>
      <p className="mt-8 text-center text-sm text-ink-muted">
        Source: <ExternalLink href={show.url}>{show.artist.name} setlist on setlist.fm</ExternalLink>
      </p>
    </div>
  );
}

function setLabel(set: SongSet, index: number): string {
  if (set.name) return set.name;
  if (set.encore) return set.encore > 1 ? `Encore ${set.encore}` : 'Encore';
  return index > 0 ? `Set ${index + 1}` : '';
}
