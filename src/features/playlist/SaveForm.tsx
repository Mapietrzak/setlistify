import type { FormEvent } from 'react';
import { useRef, useState } from 'react';
import { Button, buttonStyles, TextField } from '../../components/ui';
import { base64Of, drawCover } from '../../lib/covers/drawCover';
import { errorMessage } from '../../lib/errors';
import { countLabel, formatDate, placeName } from '../../lib/format';
import type { Show } from '../../lib/setlistfm/parse';
import type { Playlist } from '../../lib/spotify/api';
import { addTracks, createPlaylist, uploadCover } from '../../lib/spotify/api';
import { useAsync } from '../../lib/useAsync';

/** Spotify's limits. */
const MAX_NAME = 100;
const MAX_DESCRIPTION = 300;

interface SaveFormProps {
  show: Show;
  uris: string[];
  /** False while songs are still being matched. */
  ready: boolean;
  /** Called once the playlist exists, when the song list can't change any more. */
  onStart: () => void;
}

interface Progress {
  playlist: Playlist;
  uris: string[];
  added: number;
}

export function SaveForm({ show, uris, ready, onStart }: SaveFormProps) {
  const date = formatDate(show.date);
  const cover = useAsync('cover', () =>
    drawCover({ title: show.artist.name, lines: [show.venue.name, show.venue.city, date].filter(Boolean) }),
  );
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
        const playlist = await createPlaylist({
          name: text('name') || show.artist.name,
          description: text('description'),
          isPublic: form.has('public'),
        });
        progress.current = { playlist, uris, added: 0 };
        onStart();
      }
      const saved = progress.current;
      const start = saved.added;
      await addTracks(saved.playlist.id, saved.uris.slice(start), (count) => (saved.added = start + count));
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
        <h2 className="font-display text-3xl font-semibold">Playlist ready</h2>
        <p className="mt-2 mb-6 text-lg text-ink-muted">
          {countLabel(progress.current.uris.length, 'song')} saved to your Spotify account.
          {coverFailed && " The cover didn't upload, so Spotify will show its own."}
        </p>
        <a href={progress.current.playlist.url} target="_blank" rel="noopener" className={buttonStyles.primary}>
          Open in Spotify
        </a>
      </section>
    );
  }

  const saving = stage === 'saving';
  return (
    <form onSubmit={save} className="mt-12 rounded-xl border border-line bg-stage/70 p-6">
      <h2 className="font-display text-3xl font-semibold">Save to Spotify</h2>
      <div className="mt-5 grid gap-8 sm:grid-cols-[1fr_12rem]">
        <div className="space-y-5">
          <TextField
            label="Playlist name"
            name="name"
            prose
            maxLength={MAX_NAME}
            readOnly={stage !== 'editing'}
            defaultValue={`${show.artist.name} at ${show.venue.name}, ${date}`.slice(0, MAX_NAME)}
          />
          <TextField
            label="Description"
            name="description"
            prose
            maxLength={MAX_DESCRIPTION}
            readOnly={stage !== 'editing'}
            defaultValue={describeShow(show, date)}
          />
          <Checkbox name="public" label="Show on my Spotify profile" />
          <Checkbox name="cover" label="Use this cover" defaultChecked />
        </div>
        {cover.data && <img src={cover.data} alt="Playlist cover preview" className="w-48 rounded-xs" />}
      </div>
      {error && (
        <p role="alert" className="mt-6 text-danger">
          {stage === 'failed' && 'The playlist was created, but not everything was added. '}
          {error}
        </p>
      )}
      <Button type="submit" className="mt-6" disabled={!ready || saving || uris.length === 0}>
        {saving
          ? 'Saving…'
          : stage === 'failed'
            ? 'Finish the playlist'
            : ready
              ? `Create playlist with ${countLabel(uris.length, 'song')}`
              : 'Matching songs…'}
      </Button>
    </form>
  );
}

function describeShow(show: Show, date: string): string {
  const credit = ` Setlist from setlist.fm: ${show.url}`;
  const about = `${show.artist.name} live at ${[show.venue.name, placeName(show.venue)].filter(Boolean).join(', ')}, ${date}.`;
  return about.slice(0, Math.max(0, MAX_DESCRIPTION - credit.length)) + credit;
}

function Checkbox({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 accent-accent" />
      {label}
    </label>
  );
}
