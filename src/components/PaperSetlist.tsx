import type { ReactNode } from 'react';

interface PaperSetlistProps {
  title: string;
  children: ReactNode;
}

/** The app's signature element: a handwritten setlist taped to the stage floor. */
export function PaperSetlist({ title, children }: PaperSetlistProps) {
  return (
    <section className="relative w-full max-w-sm rotate-3 bg-linear-to-b from-paper to-paper-shade px-9 pt-11 pb-14 text-paper-ink shadow-2xl shadow-black/60">
      <Tape className="-left-7 -rotate-28" />
      <Tape className="-right-7 rotate-28" />
      <h2 className="border-b-3 border-paper-ink pb-2 font-display text-2xl font-bold tracking-widest uppercase">
        {title}
      </h2>
      <ol className="mt-4 font-hand text-3xl leading-snug font-semibold">{children}</ol>
    </section>
  );
}

interface SetlistSongProps {
  position?: number;
  /** "skipped" songs are crossed out, "done" songs are ticked off. */
  state?: 'skipped' | 'done';
  children: ReactNode;
}

export function SetlistSong({ position, state, children }: SetlistSongProps) {
  return (
    <li className={`flex gap-4 ${state === 'done' ? 'text-done' : ''}`}>
      <span className="w-5 shrink-0 text-right text-paper-muted tabular-nums">{position ?? '–'}</span>
      {state === 'skipped' ? (
        <s className="text-paper-muted decoration-strike decoration-3">{children}</s>
      ) : (
        <span>
          {children}
          {state === 'done' && ' ✓'}
        </span>
      )}
    </li>
  );
}

export function EncoreBreak() {
  return <li className="mt-2 font-display text-lg tracking-widest text-strike uppercase">Encore</li>;
}

function Tape({ className }: { className: string }) {
  return <span aria-hidden="true" className={`absolute -top-3 h-9 w-28 bg-[#ebe1be]/75 shadow-sm ${className}`} />;
}
