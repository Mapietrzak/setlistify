import type { ReactNode } from 'react';

interface PaperSetlistProps {
  title: string;
  subtitle?: string;
  /** Tilt less, so a full-length setlist stays on the screen. */
  long?: boolean;
  children: ReactNode;
}

/** The app's signature element: a handwritten setlist taped to the stage floor. */
export function PaperSetlist({ title, subtitle, long = false, children }: PaperSetlistProps) {
  return (
    <section
      className={`relative w-full max-w-sm bg-linear-to-b from-paper to-paper-shade px-7 pt-11 pb-14 text-paper-ink shadow-2xl shadow-black/60 sm:px-9 ${long ? 'rotate-[0.4deg] sm:rotate-1' : 'rotate-2'}`}
    >
      <Tape className="-left-5 -rotate-28" />
      <Tape className="-right-5 rotate-28" />
      <h2 className="font-display text-2xl leading-tight font-bold tracking-widest uppercase">{title}</h2>
      {subtitle && <p className="text-paper-muted">{subtitle}</p>}
      <ol className="mt-2 border-t-3 border-paper-ink pt-4 font-hand text-3xl leading-snug font-semibold">
        {children}
      </ol>
    </section>
  );
}

interface SetlistSongProps {
  position?: number;
  /** "skipped" songs are crossed out, "done" songs are ticked off, "tape" songs weren't performed, "guess" ones may not have been. */
  state?: 'skipped' | 'done' | 'tape' | 'guess';
  note?: string;
  children: ReactNode;
}

const SONG_STYLES = { skipped: '', done: 'text-done', tape: 'text-paper-muted', guess: '' };

export function SetlistSong({ position, state, note, children }: SetlistSongProps) {
  return (
    <li className={`flex gap-4 ${state ? SONG_STYLES[state] : ''}`}>
      <span className="w-6 shrink-0 text-right text-paper-muted tabular-nums">{position ?? '–'}</span>
      <span className="min-w-0 wrap-break-word">
        {state === 'skipped' ? <s className="text-paper-muted decoration-strike decoration-3">{children}</s> : children}
        {state === 'done' && ' ✓'}
        {state === 'guess' && (
          <span className="text-paper-muted">
            {' '}
            <span aria-hidden="true">?</span>
            <span className="sr-only">(estimated)</span>
          </span>
        )}
        {note && <span className="block text-xl leading-tight text-paper-muted">{note}</span>}
      </span>
    </li>
  );
}

export function SetBreak({ children }: { children: ReactNode }) {
  return <li className="mt-2 font-display text-lg tracking-widest text-strike uppercase">{children}</li>;
}

function Tape({ className }: { className: string }) {
  return <span aria-hidden="true" className={`absolute -top-3 h-9 w-28 bg-[#ebe1be]/75 shadow-sm ${className}`} />;
}
