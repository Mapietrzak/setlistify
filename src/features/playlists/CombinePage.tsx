import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Page } from '../../app/Layout';
import { countLabel } from '../../lib/format';
import { MAX_PLAYLIST_SONGS, withoutDuplicates } from '../../lib/playlists/organize';
import type { LibrarySong, PlaylistSummary } from '../../lib/spotify/library';
import { getMyPlaylists, getPlaylistSongs, LIKED_SONGS } from '../../lib/spotify/library';
import { useAsync } from '../../lib/useAsync';
import { MAX_DESCRIPTION, SaveForm } from '../playlist/SaveForm';
import { LoadError, Loading } from '../shows/Status';
import { SkippedNote } from './SkippedNote';

interface Source {
  playlist: PlaylistSummary;
  songs: LibrarySong[];
  skipped: number;
}

/** Put several playlists together as a new one. */
export function CombinePage() {
  const [query] = useSearchParams();
  const ids = [...new Set(query.get('ids')?.split(',').filter(Boolean))];
  const [read, setRead] = useState(0);

  async function load(): Promise<Source[]> {
    const playlists = [LIKED_SONGS, ...(await getMyPlaylists())];
    const sources: Source[] = [];
    let before = 0;
    for (const id of ids) {
      const playlist = playlists.find((item) => item.id === id);
      if (!playlist) continue;
      const start = before;
      const result = await getPlaylistSongs(id, (count) => setRead(start + count));
      before += result.songs.length + result.skipped;
      sources.push({ playlist, ...result });
    }
    return sources;
  }
  const { data: sources, error, retry } = useAsync(ids.join(), load);

  return (
    <Page title="Combine playlists">
      <Link to="/playlists" className="mt-4 inline-block text-accent underline underline-offset-3 hover:text-ink">
        Back to your playlists
      </Link>
      {error && <LoadError message={error} onRetry={retry} />}
      {!sources && !error && (
        <Loading>
          {read > 0 ? `Reading your playlists… ${countLabel(read, 'song')}` : 'Reading your playlists…'}
        </Loading>
      )}
      {sources && sources.length < 2 && <p className="mt-8 text-lg">Pick at least two playlists to combine.</p>}
      {sources && sources.length >= 2 && <Combine key={ids.join()} sources={sources} />}
    </Page>
  );
}

function Combine({ sources }: { sources: Source[] }) {
  const [dedupe, setDedupe] = useState(true);
  const [locked, setLocked] = useState(false);
  const all = sources.flatMap(({ songs }) => songs);
  const unique = withoutDuplicates(all);
  const duplicates = all.length - unique.length;
  const songs = dedupe ? unique : all;
  const names = sources.map(({ playlist }) => playlist.name);

  return (
    <>
      <ol className="mt-6 list-decimal space-y-1 pl-6 text-lg marker:text-ink-muted">
        {sources.map(({ playlist, songs: own }) => (
          <li key={playlist.id}>
            {playlist.name} <span className="text-ink-muted">({countLabel(own.length, 'song')})</span>
          </li>
        ))}
      </ol>
      <SkippedNote count={sources.reduce((sum, { skipped }) => sum + skipped, 0)} />
      {duplicates > 0 ? (
        <label className="mt-6 flex cursor-pointer items-center gap-3 text-lg">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={dedupe}
            disabled={locked}
            onChange={() => setDedupe(!dedupe)}
          />
          Leave out {countLabel(duplicates, 'duplicate')}
        </label>
      ) : (
        <p className="mt-6 text-lg text-ink-muted">No duplicates found.</p>
      )}
      {songs.length > MAX_PLAYLIST_SONGS ? (
        <p role="alert" className="mt-6 text-danger">
          That's {countLabel(songs.length, 'song')}. A Spotify playlist can hold {MAX_PLAYLIST_SONGS.toLocaleString()}.
        </p>
      ) : (
        <SaveForm
          name={names.join(' + ')}
          description={`Combined from ${names.join(', ')}.`.slice(0, MAX_DESCRIPTION)}
          cover={{ title: names.length > 3 ? 'Combined' : names.join(' + '), lines: [] }}
          uris={songs.map(({ uri }) => uri)}
          ready
          onStart={() => setLocked(true)}
        />
      )}
    </>
  );
}
