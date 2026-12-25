import { useState } from 'react';
import { Link } from 'react-router';
import { Page } from '../../app/Layout';
import { buttonStyles, TextField } from '../../components/ui';
import { countLabel } from '../../lib/format';
import { normalize } from '../../lib/matching/match';
import { getMyPlaylists, LIKED_SONGS } from '../../lib/spotify/library';
import { useAsync } from '../../lib/useAsync';
import { LoadError, Loading } from '../shows/Status';

/** Pick playlists to combine, or one to split. */
export function PlaylistsPage() {
  const {
    data: playlists,
    error,
    retry,
  } = useAsync('playlists', async () => [LIKED_SONGS, ...(await getMyPlaylists())]);
  const [filter, setFilter] = useState('');
  /** In the order they were ticked, which is the order they're combined in. */
  const [picked, setPicked] = useState<string[]>([]);
  const wanted = normalize(filter);
  const shown = playlists?.filter(({ id, name }) => picked.includes(id) || normalize(name).includes(wanted)) ?? [];

  function toggle(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));
  }

  return (
    <Page title="Playlists">
      <p className="mt-4 max-w-xl text-lg text-ink-muted">
        Tick your liked songs or a playlist to split it, or several to combine them. Either way you get new playlists,
        and the originals stay as they are.
      </p>
      {error && <LoadError message={error} onRetry={retry} />}
      {!playlists && !error && <Loading>Getting your playlists…</Loading>}
      {playlists && (
        <>
          <div className="mt-8">
            <TextField
              label="Find a playlist"
              type="search"
              prose
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </div>
          <ul className="mt-6 divide-y divide-line border-y border-line">
            {shown.map(({ id, name, owner, image, songCount }) => (
              <li key={id}>
                <label className="flex cursor-pointer items-center gap-4 px-2 py-2.5 hover:bg-white/6">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-accent"
                    checked={picked.includes(id)}
                    onChange={() => toggle(id)}
                  />
                  {image ? (
                    <img src={image} alt="" loading="lazy" className="size-11 shrink-0 rounded-xs object-cover" />
                  ) : (
                    <span
                      aria-hidden
                      className="flex size-11 shrink-0 items-center justify-center rounded-xs bg-white/8 text-xl text-accent"
                    >
                      {id === LIKED_SONGS.id && '♥'}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 wrap-break-word">
                    {name}
                    {owner && <span className="block text-sm text-ink-muted">by {owner}</span>}
                  </span>
                  <span className="shrink-0 text-sm text-ink-muted">
                    {songCount !== null && countLabel(songCount, 'song')}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="mt-6 text-ink-muted">No playlists with that name.</p>}
          <p className="mt-4 text-sm text-ink-muted">
            Playlists made by Spotify, such as Discover Weekly, aren't listed because apps can't open them.
          </p>
          {picked.length > 0 && (
            <div className="sticky bottom-4 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-stage p-4">
              <p role="status">{countLabel(picked.length, 'playlist')} ticked</p>
              {picked.length === 1 ? (
                <Link to={`/playlists/${encodeURIComponent(picked[0]!)}/split`} className={buttonStyles.primary}>
                  Split it
                </Link>
              ) : (
                <Link
                  to={`/playlists/combine?ids=${picked.map(encodeURIComponent).join()}`}
                  className={buttonStyles.primary}
                >
                  Combine them
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </Page>
  );
}
