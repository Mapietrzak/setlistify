import type { ButtonHTMLAttributes, FormEvent } from 'react';
import { useState } from 'react';
import { Button, ExternalLink, TextField } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import type { Match, WantedSong } from '../../lib/matching/match';
import type { Track } from '../../lib/spotify/api';
import { searchTracks } from '../../lib/spotify/api';

interface SongRowProps {
  song: WantedSong;
  /** Undefined while still looking. */
  match: Match | undefined;
  track: Track | null;
  sure: boolean;
  leftOut: boolean;
  /** True once saving has started. */
  locked: boolean;
  onChoose: (track: Track) => void;
  onToggle: () => void;
}

export function SongRow({ song, match, track, sure, leftOut, locked, onChoose, onToggle }: SongRowProps) {
  const [open, setOpen] = useState(false);
  const status = leftOut ? 'Left out' : !match ? '' : !track ? 'Not found' : !sure ? 'Check this one' : '';

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <TrackImage track={track} />
        <div className={`min-w-0 flex-1 basis-52 ${leftOut ? 'opacity-60' : ''}`}>
          <p className="text-lg font-semibold wrap-break-word">
            {leftOut ? <s>{song.title}</s> : song.title}
            {status && (
              <span className={`ml-3 text-sm ${status === 'Not found' ? 'text-danger' : 'text-accent'}`}>{status}</span>
            )}
          </p>
          <p className="text-sm wrap-break-word text-ink-muted">
            {track ? (
              <>
                <ExternalLink href={track.url}>{track.title}</ExternalLink> · {describe(track)}
              </>
            ) : match ? (
              'Search for it yourself, or it will be skipped.'
            ) : (
              'Looking…'
            )}
          </p>
        </div>
        {match && !locked && (
          <div className="flex gap-4 text-sm">
            {!leftOut && (
              <RowButton
                aria-expanded={open}
                aria-label={`${track ? 'Change' : 'Find'} ${song.title}`}
                onClick={() => setOpen(!open)}
              >
                {open ? 'Close' : track ? 'Change' : 'Find'}
              </RowButton>
            )}
            <RowButton aria-label={`${leftOut ? 'Put back' : 'Leave out'} ${song.title}`} onClick={onToggle}>
              {leftOut ? 'Put back' : 'Leave out'}
            </RowButton>
          </div>
        )}
      </div>
      {open && match && !leftOut && !locked && (
        <Picker
          song={song}
          options={match.options}
          current={track}
          onChoose={(choice) => {
            onChoose(choice);
            setOpen(false);
          }}
        />
      )}
    </li>
  );
}

interface PickerProps {
  song: WantedSong;
  options: Track[];
  current: Track | null;
  onChoose: (track: Track) => void;
}

function Picker({ song, options, current, onChoose }: PickerProps) {
  const [results, setResults] = useState<Track[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = results ?? options;

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('song')).trim();
    if (!text) return;
    setBusy(true);
    setError('');
    try {
      setResults(await searchTracks(text));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-line bg-stage/70 p-4">
      <form onSubmit={search} className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <TextField
            label="Search Spotify"
            name="song"
            prose
            defaultValue={`${song.title} ${song.coverOf ?? song.performer}`}
            error={error}
          />
        </div>
        <Button type="submit" variant="quiet" disabled={busy}>
          {busy ? 'Searching…' : 'Search'}
        </Button>
      </form>
      {results?.length === 0 && <p className="mt-4 text-ink-muted">No songs found. Try fewer words.</p>}
      <ul className="mt-4 max-h-80 space-y-1 overflow-y-auto">
        {shown.map((track) => (
          <li key={track.id}>
            <button
              type="button"
              aria-pressed={track.id === current?.id}
              onClick={() => onChoose(track)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left hover:bg-white/8 aria-pressed:bg-white/12"
            >
              <TrackImage track={track} />
              <span className="min-w-0 wrap-break-word">
                <span className="block font-semibold">{track.title}</span>
                <span className="block text-sm text-ink-muted">{describe(track)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RowButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="cursor-pointer py-1 text-ink-muted underline underline-offset-3 hover:text-ink"
      {...props}
    />
  );
}

function TrackImage({ track }: { track: Track | null }) {
  return track?.image ? (
    <img src={track.image} alt="" loading="lazy" className="size-12 shrink-0 rounded-xs" />
  ) : (
    <span aria-hidden="true" className="size-12 shrink-0 rounded-xs border border-dashed border-line" />
  );
}

function describe(track: Track): string {
  return [track.artists.join(', '), track.album].filter(Boolean).join(' · ');
}
