import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Page } from '../../app/Layout';
import { Button, ExternalLink, TextField } from '../../components/ui';
import { errorMessage, UserError } from '../../lib/errors';
import { countLabel } from '../../lib/format';
import type { Genres } from '../../lib/musicbrainz/genres';
import { findGenres } from '../../lib/musicbrainz/genres';
import type { SongGroup, SplitMethod } from '../../lib/playlists/organize';
import { MAX_PLAYLIST_SONGS, mergeGroups, moveSong, splitSongs } from '../../lib/playlists/organize';
import type { Playlist } from '../../lib/spotify/api';
import { addTracks, createPlaylist } from '../../lib/spotify/api';
import type { LibrarySong, PlaylistSummary } from '../../lib/spotify/library';
import { getMyPlaylists, getPlaylistSongs, LIKED_SONGS } from '../../lib/spotify/library';
import { useAsync } from '../../lib/useAsync';
import { MAX_DESCRIPTION, MAX_NAME } from '../playlist/SaveForm';
import { LoadError, Loading } from '../shows/Status';
import { SkippedNote } from './SkippedNote';

interface Choice {
  method: SplitMethod;
  amount: number;
}

const MANY_SONGS = 1000;
const MANY_SONGS_AMOUNT = 25;
/** Each song has a menu of every group, so a long list would be slow to show at once. */
const SONGS_SHOWN = 100;

const AMOUNT_LABELS: Partial<Record<SplitMethod, string>> = {
  artist: 'Fewest songs for an artist to get a playlist',
  genre: 'Fewest songs for a genre to get a playlist',
  size: 'Songs in each playlist',
};

const METHODS: (Choice & { label: string })[] = [
  { method: 'artist', label: 'Artist', amount: 5 },
  { method: 'genre', label: 'Genre', amount: 5 },
  { method: 'decade', label: 'Decade', amount: 0 },
  { method: 'added', label: 'Year added', amount: 0 },
  { method: 'size', label: 'Number of songs', amount: 50 },
];

/** Turn one playlist into several new ones. */
export function SplitPage() {
  const { id = '' } = useParams();
  const [[read, total], setRead] = useState([0, 0]);
  const { data, error, retry } = useAsync(id, async () => {
    const playlist = id === LIKED_SONGS.id ? LIKED_SONGS : (await getMyPlaylists()).find((item) => item.id === id);
    if (!playlist) throw new UserError("That playlist isn't in your Spotify library any more.");
    return { playlist, ...(await getPlaylistSongs(id, (...counts) => setRead(counts))) };
  });

  return (
    <Page title={data ? `Split ${data.playlist.name}` : 'Split a playlist'}>
      <Link to="/playlists" className="mt-4 inline-block text-accent underline underline-offset-3 hover:text-ink">
        Back to your playlists
      </Link>
      {error && <LoadError message={error} onRetry={retry} />}
      {!data && !error && (
        <Loading>
          {read > 0 ? `Reading the songs… ${read.toLocaleString()} of ${total.toLocaleString()}` : 'Reading the songs…'}
        </Loading>
      )}
      {data && (
        <>
          <SkippedNote count={data.skipped} />
          {data.songs.length < 2 ? (
            <p className="mt-8 text-lg">There aren't enough songs in it to split.</p>
          ) : (
            <Split key={id} source={data.playlist} songs={data.songs} />
          )}
        </>
      )}
    </Page>
  );
}

interface EditableGroup extends SongGroup {
  ticked: boolean;
}

/** How far the genre lookup has got, or what went wrong. */
interface Lookup {
  done: number;
  total: number;
  error: string;
}

/** What's on Spotify so far for a group, so trying again after an error carries on from there. */
interface Saved {
  playlist: Playlist;
  added: number;
  done: boolean;
}

function Split({ source, songs }: { source: PlaylistSummary; songs: LibrarySong[] }) {
  const { name } = source;
  const liked = source.id === LIKED_SONGS.id;
  const methods = METHODS.map((choice) => ({
    ...choice,
    label: liked && choice.method === 'added' ? 'Year liked' : choice.label,
    // Someone with thousands of songs would otherwise start with hundreds of playlists.
    amount: choice.method === 'artist' && songs.length > MANY_SONGS ? MANY_SONGS_AMOUNT : choice.amount,
  }));
  const addedWord = liked ? 'Liked' : 'Added';
  const [{ method, amount }, setChoice] = useState<Choice>(methods[0]!);
  const [groups, setGroups] = useState(() => groupsFor(name, songs, { ...methods[0]!, addedWord }));
  const [stage, setStage] = useState<'editing' | 'saving' | 'failed' | 'saved'>('editing');
  const [error, setError] = useState('');
  const progress = useRef(new Map<string, Saved>());
  const [savedCount, setSavedCount] = useState(0);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const lookupControl = useRef<AbortController>(null);
  useEffect(() => () => lookupControl.current?.abort(), []);
  const chosen = groups.filter((group) => group.ticked && group.songs.length > 0);
  const tooBig = chosen.find((group) => group.songs.length > MAX_PLAYLIST_SONGS);

  async function choose(choice: Choice) {
    lookupControl.current?.abort();
    setChoice(choice);
    setLookup(null);
    if (choice.method !== 'genre') {
      setGroups(groupsFor(name, songs, { ...choice, addedWord }));
      return;
    }
    const control = new AbortController();
    lookupControl.current = control;
    const { signal } = control;
    try {
      const genres = await findGenres(
        songs.flatMap(({ artistId }) => artistId ?? []),
        { signal, onProgress: (done, total) => setLookup({ done, total, error: '' }) },
      );
      if (signal.aborted) return;
      setGroups(groupsFor(name, songs, { ...choice, addedWord, genres }));
      setLookup(null);
    } catch (reason) {
      if (!signal.aborted) setLookup({ done: 0, total: 0, error: errorMessage(reason) });
    }
  }

  function change(id: string, changes: Partial<EditableGroup>) {
    setGroups((current) => current.map((group) => (group.id === id ? { ...group, ...changes } : group)));
  }

  function move(from: string, index: number, to: string) {
    setGroups((current) => moveSong(current, from, index, to));
  }

  function merge(from: string, to: string) {
    setGroups((current) => mergeGroups(current, from, to));
  }

  async function save() {
    setStage('saving');
    setError('');
    try {
      for (const group of chosen) {
        let saved = progress.current.get(group.id);
        if (saved?.done) continue;
        if (!saved) {
          const playlist = await createPlaylist({
            name: (group.name.trim() || name).slice(0, MAX_NAME),
            description: `Split from ${name}.`.slice(0, MAX_DESCRIPTION),
            isPublic: false,
          });
          saved = { playlist, added: 0, done: false };
          progress.current.set(group.id, saved);
        }
        const current = saved;
        const start = current.added;
        const uris = group.songs.slice(start).map(({ uri }) => uri);
        await addTracks(current.playlist.id, uris, (count) => (current.added = start + count));
        current.done = true;
        setSavedCount((count) => count + 1);
      }
      setStage('saved');
      window.scrollTo(0, 0);
    } catch (reason) {
      setError(errorMessage(reason));
      setStage(progress.current.size > 0 ? 'failed' : 'editing');
    }
  }

  if (stage === 'saved') {
    return (
      <section role="status" className="mt-8 rounded-xl border border-line bg-stage/70 p-6">
        <h2 className="font-display text-3xl font-semibold">{countLabel(chosen.length, 'playlist')} ready</h2>
        <p className="mt-2 text-lg text-ink-muted">They're saved to your Spotify account as private playlists.</p>
        <ul className="mt-4 space-y-2">
          {chosen.map((group) => (
            <li key={group.id}>
              <ExternalLink href={progress.current.get(group.id)!.playlist.url}>{group.name}</ExternalLink>{' '}
              <span className="text-ink-muted">({countLabel(group.songs.length, 'song')})</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const editing = stage === 'editing';
  return (
    <>
      <fieldset disabled={!editing}>
        <div role="group" aria-label="Split by" className="mt-6 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-lg">Split by</span>
          {methods.map((choice) => (
            <Button
              key={choice.method}
              variant="quiet"
              className="aria-pressed:border-accent aria-pressed:text-accent"
              aria-pressed={method === choice.method}
              onClick={() => choose(choice)}
            >
              {choice.label}
            </Button>
          ))}
        </div>
        {AMOUNT_LABELS[method] && (
          <div className="mt-5 max-w-xs">
            <TextField
              key={method}
              label={AMOUNT_LABELS[method]}
              type="number"
              min={1}
              max={10_000}
              defaultValue={amount}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (value >= 1) choose({ method, amount: value });
              }}
            />
          </div>
        )}
        {method === 'genre' && (
          <p className="mt-4 max-w-xl text-ink-muted">
            Goes by each song's main artist, so all of an artist's songs land together. Genres come from MusicBrainz, a
            free music database, which is only sent the artists' Spotify IDs.
          </p>
        )}
        {method === 'decade' && (
          <p className="mt-4 text-ink-muted">
            Goes by when the album came out, so remasters and greatest hits may land in a later decade.
          </p>
        )}

        {!lookup && (
          <>
            <h2 className="mt-10 font-display text-3xl font-semibold">{countLabel(groups.length, 'group')}</h2>
            {groups.length > 1 && (
              <button
                type="button"
                className="mt-1 cursor-pointer text-accent underline underline-offset-3 hover:text-ink"
                onClick={() => setGroups(groups.map((group) => ({ ...group, ticked: chosen.length === 0 })))}
              >
                {chosen.length === 0 ? 'Tick all' : 'Untick all'}
              </button>
            )}
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {groups.map((group) => (
                <Group key={group.id} group={group} groups={groups} onChange={change} onMove={move} onMerge={merge} />
              ))}
            </ul>
          </>
        )}
      </fieldset>
      {lookup?.error && <LoadError message={lookup.error} onRetry={() => choose({ method, amount })} />}
      {lookup && !lookup.error && (
        <Loading>{`Looking up genres… ${lookup.done.toLocaleString()} of ${countLabel(lookup.total, 'artist')}`}</Loading>
      )}
      {!lookup && tooBig && (
        <p role="alert" className="mt-6 text-danger">
          {tooBig.name} has {countLabel(tooBig.songs.length, 'song')}, but a Spotify playlist can only hold{' '}
          {MAX_PLAYLIST_SONGS.toLocaleString()}. Untick it or split it another way.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-6 text-danger">
          {stage === 'failed' && `Not everything was saved (${savedCount} of ${chosen.length} finished). `}
          {error}
        </p>
      )}
      {!lookup && (
        <Button className="mt-8" disabled={chosen.length === 0 || Boolean(tooBig) || stage === 'saving'} onClick={save}>
          {stage === 'saving'
            ? `Saving ${Math.min(savedCount + 1, chosen.length)} of ${chosen.length}…`
            : stage === 'failed'
              ? 'Finish the playlists'
              : `Create ${countLabel(chosen.length, 'playlist')}`}
        </Button>
      )}
    </>
  );
}

function groupsFor(
  name: string,
  songs: LibrarySong[],
  options: Choice & { addedWord: 'Added' | 'Liked'; genres?: Genres },
) {
  return splitSongs(songs, options).map((group): EditableGroup => {
    // "Liked in 2021" already says where the songs are from.
    if (options.method === 'added' && options.addedWord === 'Liked') return { ...group, ticked: true };
    // Keep the original's name, so they're easy to find together on Spotify. Shorten it rather than the group's.
    const room = Math.max(0, MAX_NAME - group.name.length - 2);
    return { ...group, name: `${name.slice(0, room)}: ${group.name}`.slice(0, MAX_NAME), ticked: true };
  });
}

interface GroupProps {
  group: EditableGroup;
  groups: EditableGroup[];
  onChange: (id: string, changes: Partial<EditableGroup>) => void;
  onMove: (from: string, index: number, to: string) => void;
  onMerge: (from: string, to: string) => void;
}

function Group({ group, groups, onChange, onMove, onMerge }: GroupProps) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(SONGS_SHOWN);
  const others = groups
    .filter((other) => other.id !== group.id)
    .map((other) => (
      <option key={other.id} value={other.id}>
        {other.name}
      </option>
    ));
  return (
    <li className={`px-2 py-3 ${group.ticked ? '' : 'text-ink-muted'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <input
          type="checkbox"
          aria-label={`Make ${group.name}`}
          className="size-4 shrink-0 cursor-pointer accent-accent"
          checked={group.ticked}
          onChange={() => onChange(group.id, { ticked: !group.ticked })}
        />
        <input
          type="text"
          aria-label="Playlist name"
          maxLength={MAX_NAME}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5"
          value={group.name}
          onChange={(event) => onChange(group.id, { name: event.target.value })}
        />
        <button
          type="button"
          aria-expanded={open}
          className="shrink-0 cursor-pointer text-sm text-accent underline underline-offset-3 hover:text-ink"
          onClick={() => setOpen(!open)}
        >
          {countLabel(group.songs.length, 'song')}
        </button>
      </div>
      {open && (
        <ul className="mt-3 space-y-2 pl-8">
          {others.length > 0 && (
            <li>
              <select
                aria-label={`Move everything in ${group.name}`}
                className="max-w-full rounded-lg border border-line bg-stage px-2 py-1 text-sm"
                value=""
                onChange={(event) => onMerge(group.id, event.target.value)}
              >
                <option value="">Move all of these to…</option>
                {others}
              </select>
            </li>
          )}
          {group.songs.slice(0, shown).map((song, index) => (
            <li key={`${song.uri} ${index}`} className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="min-w-40 flex-1 wrap-break-word">
                {song.title} <span className="text-sm text-ink-muted">by {song.artists.join(', ')}</span>
              </span>
              {others.length > 0 && (
                <select
                  aria-label={`Move ${song.title}`}
                  className="max-w-48 rounded-lg border border-line bg-stage px-2 py-1 text-sm"
                  value=""
                  onChange={(event) => onMove(group.id, index, event.target.value)}
                >
                  <option value="">Move to…</option>
                  {others}
                </select>
              )}
            </li>
          ))}
          {group.songs.length > shown && (
            <li>
              <button
                type="button"
                className="cursor-pointer text-sm text-accent underline underline-offset-3 hover:text-ink"
                onClick={() => setShown(shown + SONGS_SHOWN)}
              >
                Show more ({countLabel(group.songs.length - shown, 'song')} left)
              </button>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}
