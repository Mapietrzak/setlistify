import { Link, useParams, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { PaperSetlist, SetBreak, SetlistSong } from '../../components/PaperSetlist';
import { Button, buttonStyles, ExternalLink } from '../../components/ui';
import { countLabel, formatDate, placeName } from '../../lib/format';
import { getOtherPerformers, getShow, localIsoDate } from '../../lib/setlistfm/client';
import type { Show, SongSet } from '../../lib/setlistfm/parse';
import { removeFilledSet, saveNights } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';
import { isOwnAct, ownAct, withFilledSongs } from '../../lib/tracker/filled';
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

function ShowDetails({ show: official }: { show: Show }) {
  const { nights, sets } = useShowLog();
  const show = withFilledSongs(official, sets[official.id]);
  const others = useAsync('others', () => getOtherPerformers(official));
  const ownActs = Object.entries(sets).flatMap(([id, set]) =>
    set.act?.nightId === official.id ? (ownAct(id, official, set) ?? []) : [],
  );
  const allOthers = [...(others.data ?? []).map((other) => withFilledSongs(other, sets[other.id])), ...ownActs];
  // Kept in the address, so the choice survives going to the playlist page and back.
  const [query, setQuery] = useSearchParams();
  const logged = nights.find((night) => night.id === show.id);
  const included = new Set(query.get('with')?.split(',').filter(Boolean) ?? logged?.others);
  const chosen = allOthers.filter((other) => included.has(other.id));
  const withParam = included.size ? `with=${[...included].join()}` : '';
  const hasSongs = [show, ...chosen].some((item) => item.songCount > 0);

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
        {[formatDate(show.date, { dateStyle: 'full' }), show.tour, songsLabel(show)].filter(Boolean).join(' · ')}
      </p>
      <p className="mt-3">
        <Link to={`/artist/${show.artist.mbid}`} className="text-accent underline underline-offset-3 hover:text-ink">
          More {show.artist.name} shows
        </Link>
      </p>

      {others.error && <LoadError message={`Couldn't check who else played. ${others.error}`} onRetry={others.retry} />}
      {allOthers.length > 0 && (
        <fieldset className="mt-8 rounded-xl border border-line bg-stage/70 px-6 pt-2 pb-5">
          <legend className="px-2 font-display text-xl font-semibold">Also played that night</legend>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {allOthers.map((other) => (
              <label key={other.id} className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={included.has(other.id)}
                  onChange={() => toggle(other.id)}
                />
                <span>
                  {other.artist.name} <span className="text-ink-muted">({songsLabel(other)})</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-4">
        {hasSongs && (
          <Link to={`/show/${show.id}/playlist?${withParam}`} className={buttonStyles.primary}>
            Make a playlist
          </Link>
        )}
        <AttendButton show={show} others={[...included]} />
      </div>

      {others.data && (
        <p className="mt-6 text-ink-muted">
          Someone missing?{' '}
          <Link
            to={`/show/${show.id}/add-act?${withParam}`}
            className="text-accent underline underline-offset-3 hover:text-ink"
          >
            Add another act
          </Link>
        </p>
      )}

      <div className="mt-14 flex flex-col items-center gap-14">
        <Setlist show={show} fillLink={`/show/${show.id}/fill?${withParam}`} />
        {chosen.map((other) => (
          <Setlist
            key={other.id}
            show={other}
            fillLink={`/show/${show.id}/fill?${isOwnAct(other.id) ? `artist=${other.artist.mbid}` : `act=${other.id}`}&${withParam}`}
          />
        ))}
      </div>
    </>
  );
}

function songsLabel(show: Show): string {
  if (show.songCount === 0) return 'no songs listed yet';
  return `${countLabel(show.songCount, 'song')}${show.filled ? ', filled in by you' : ''}`;
}

function Setlist({ show, fillLink }: { show: Show; fillLink: string }) {
  const isPast = show.date <= localIsoDate();
  let position = 0;
  return (
    <div className="w-full max-w-sm">
      <PaperSetlist long title={show.artist.name} subtitle={`${show.venue.name}, ${formatDate(show.date)}`}>
        {show.songCount === 0 && <li>{isPast ? 'No songs listed yet' : 'Coming soon'}</li>}
        {show.sets.flatMap((set, setIndex) => {
          const label = setLabel(set, setIndex);
          return [
            label && <SetBreak key={`set-${setIndex}`}>{label}</SetBreak>,
            ...set.songs.map((song, songIndex) => (
              <SetlistSong
                key={`${setIndex}-${songIndex}`}
                position={song.tape ? undefined : ++position}
                state={song.tape ? 'tape' : song.estimated ? 'guess' : undefined}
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
      <div className="mt-8 space-y-4 text-center text-sm text-ink-muted">
        {show.sets.some((set) => set.songs.some((song) => song.estimated)) && (
          <p className="text-base">Songs marked "?" are estimated from nearby shows.</p>
        )}
        {show.hasOfficial && (
          <p role="status" className="text-base text-success">
            setlist.fm now has this setlist.
          </p>
        )}
        {isPast && (show.songCount === 0 || show.filled) && (
          <div className="flex flex-wrap justify-center gap-3 text-base">
            <Link to={fillLink} className={buttonStyles.quiet}>
              {show.filled ? 'Edit songs' : 'Fill in the songs'}
            </Link>
            {show.filled && (
              <Button
                variant="quiet"
                onClick={() => {
                  if (show.hasOfficial || window.confirm(`Remove the songs you filled in for ${show.artist.name}?`)) {
                    removeFilledSet(show.id);
                  }
                }}
              >
                {show.hasOfficial ? 'Use the real setlist' : isOwnAct(show.id) ? 'Remove this act' : 'Remove songs'}
              </Button>
            )}
          </div>
        )}
        {!show.filled && show.songCount > 0 ? (
          <p>
            Source: <ExternalLink href={show.url}>{show.artist.name} setlist on setlist.fm</ExternalLink>
          </p>
        ) : (
          isPast &&
          !isOwnAct(show.id) && (
            <p>
              Know the real setlist? <ExternalLink href={show.url}>Add it on setlist.fm</ExternalLink> and everyone gets
              it.
            </p>
          )
        )}
      </div>
    </div>
  );
}

function setLabel(set: SongSet, index: number): string {
  if (set.name) return set.name;
  if (set.encore) return set.encore > 1 ? `Encore ${set.encore}` : 'Encore';
  return index > 0 ? `Set ${index + 1}` : '';
}
