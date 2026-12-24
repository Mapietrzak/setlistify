import type { FormEvent } from 'react';
import { useRef, useState } from 'react';
import { Button, buttonStyles, TextField } from '../../components/ui';
import type { CoverText } from '../../lib/covers/drawCover';
import { base64Of, drawCover } from '../../lib/covers/drawCover';
import { errorMessage } from '../../lib/errors';
import { countLabel } from '../../lib/format';
import type { Playlist } from '../../lib/spotify/api';
import { addTracks, createPlaylist, uploadCover } from '../../lib/spotify/api';
import { useAsync } from '../../lib/useAsync';

/** Spotify's limits. */
export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 300;

interface SaveFormProps {
  /** Starting values the user can change. */
  name: string;
  description: string;
  cover: CoverText;
  /** Add to this playlist instead of making a new one. */
  existing?: Playlist;
  uris: string[];
  /** False while songs are still being matched. */
  ready: boolean;
  /** Called once songs are about to be added, when the list can't change any more. */
  onStart: () => void;
  onCreated?: (playlist: Playlist) => void;
  /** Called with everything added so far, after each batch. */
  onAdded?: (uris: string[]) => void;
  onSaved?: () => void;
}

interface Progress {
  playlist: Playlist;
  uris: string[];
  added: number;
}

export function SaveForm(props: SaveFormProps) {
  const { uris, ready, onStart, onCreated, onAdded, onSaved } = props;
  // Creating a playlist fills in `existing` for the yearly list, which mustn't change the form partway.
  const [existing] = useState(props.existing);
  const cover = useAsync('cover', async () => (existing ? null : drawCover(props.cover)));
  /** What's already saved, so trying again after an error finishes the same playlist. */
  const progress = useRef<Progress | null>(null);
  const [stage, setStage] = useState<'editing' | 'saving' | 'failed' | 'saved'>('editing');
  const [error, setError] = useState('');
  const [coverFailed, setCoverFailed] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setStage('saving');
    setError('');
    try {
      if (!progress.current) {
        let playlist = existing;
        if (!playlist) {
          playlist = await createPlaylist({
            name: text('name') || props.name.slice(0, MAX_NAME),
            description: text('description'),
            isPublic: form.has('public'),
          });
        }
        progress.current = { playlist, uris, added: 0 };
        onStart();
        if (!existing) onCreated?.(playlist);
      }
      const saved = progress.current;
      const start = saved.added;
      await addTracks(saved.playlist.id, saved.uris.slice(start), (count) => {
        saved.added = start + count;
        onAdded?.(saved.uris.slice(0, saved.added));
      });
      onSaved?.();
    } catch (reason) {
      setError(errorMessage(reason));
      setStage(progress.current ? 'failed' : 'editing');
      return;
    }
    if (form.has('cover') && cover.data) {
      // The playlist is fine without its cover, so this isn't worth failing over.
      await uploadCover(progress.current.playlist.id, base64Of(cover.data)).catch(() => setCoverFailed(true));
    }
    setStage('saved');
  }

  if (stage === 'saved' && progress.current) {
    return (
      <section role="status" className="mt-12 rounded-xl border border-line bg-stage/70 p-6">
        <h2 className="font-display text-3xl font-semibold">{existing ? 'Playlist updated' : 'Playlist ready'}</h2>
        <p className="mt-2 mb-6 text-lg text-ink-muted">
          {countLabel(progress.current.uris.length, 'song')} {existing ? 'added.' : 'saved to your Spotify account.'}
          {coverFailed && " The cover didn't upload, so Spotify will show its own."}
        </p>
        <a href={progress.current.playlist.url} target="_blank" rel="noopener" className={buttonStyles.primary}>
          Open in Spotify
        </a>
      </section>
    );
  }

  const saving = stage === 'saving';
  const count = countLabel(uris.length, 'song');
  // An existing playlist can be "updated" with nothing, which marks the songs as skipped.
  const label = !ready
    ? 'Matching songs…'
    : saving
      ? 'Saving…'
      : stage === 'failed'
        ? 'Finish the playlist'
        : !existing
          ? `Create playlist with ${count}`
          : uris.length > 0
            ? `Add ${count}`
            : 'Skip these songs';

  return (
    <form onSubmit={save} className="mt-12 rounded-xl border border-line bg-stage/70 p-6">
      <h2 className="font-display text-3xl font-semibold">{existing ? `Add to ${props.name}` : 'Save to Spotify'}</h2>
      {!existing && (
        <div className="mt-5 grid gap-8 sm:grid-cols-[1fr_12rem]">
          <div className="space-y-5">
            <TextField
              label="Playlist name"
              name="name"
              prose
              maxLength={MAX_NAME}
              readOnly={stage !== 'editing'}
              defaultValue={props.name.slice(0, MAX_NAME)}
            />
            <TextField
              label="Description"
              name="description"
              prose
              maxLength={MAX_DESCRIPTION}
              readOnly={stage !== 'editing'}
              defaultValue={props.description}
            />
            <Checkbox name="public" label="Show on my Spotify profile" />
            <Checkbox name="cover" label="Use this cover" defaultChecked />
          </div>
          {cover.data && <img src={cover.data} alt="Playlist cover preview" className="w-48 rounded-xs" />}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-6 text-danger">
          {stage === 'failed' && 'Not everything was added. '}
          {error}
        </p>
      )}
      <Button type="submit" className="mt-6" disabled={!ready || saving || (!existing && uris.length === 0)}>
        {label}
      </Button>
    </form>
  );
}

function Checkbox({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 accent-accent" />
      {label}
    </label>
  );
}
