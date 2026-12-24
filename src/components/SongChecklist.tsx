import type { FormEvent } from 'react';
import { countLabel } from '../lib/format';
import { songKey } from '../lib/tracker/year';
import { Button, TextField } from './ui';

export interface SongRow {
  key: string;
  title: string;
  coverOf: string | null;
  /** True if the user typed it in, rather than it being an estimate. */
  sure: boolean;
  ticked: boolean;
  /** How many of the shows it's based on had it, or 0 for songs the user added. */
  playedAt: number;
  /** Shown in place of how often it was played. */
  note?: string;
}

interface SongChecklistProps {
  rows: SongRow[];
  /** How many shows the estimate is based on. */
  showCount: number;
  onToggle: (key: string) => void;
}

/** Estimated songs to tick or untick, with how often each was played. */
export function SongChecklist({ rows, showCount, onToggle }: SongChecklistProps) {
  return (
    <ul className="mt-3 divide-y divide-line border-y border-line">
      {rows.map((row) => (
        <li key={row.key}>
          <label className="flex cursor-pointer items-center gap-4 px-2 py-2.5 hover:bg-white/6">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-accent"
              checked={row.ticked}
              onChange={() => onToggle(row.key)}
            />
            <span className="min-w-0 flex-1 wrap-break-word">
              {row.title} {row.coverOf && <span className="text-sm text-ink-muted">by {row.coverOf}</span>}
            </span>
            <span className="shrink-0 text-sm text-ink-muted">
              {row.note ?? (row.playedAt > 0 ? `${row.playedAt} of ${countLabel(showCount, 'show')}` : 'added by you')}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

export function toggleRow(rows: SongRow[], key: string): SongRow[] {
  return rows.map((row) => (row.key === key ? { ...row, ticked: !row.ticked } : row));
}

/** Add a typed song. Typing one that's already listed ticks it and marks it as certain. */
export function addRow(rows: SongRow[], title: string, performer: string): SongRow[] {
  const key = songKey({ title, performer, coverOf: null });
  if (rows.some((row) => row.key === key)) {
    return rows.map((row) => (row.key === key ? { ...row, ticked: true, sure: true } : row));
  }
  return [...rows, { key, title, coverOf: null, sure: true, ticked: true, playedAt: 0 }];
}

export function AddSongForm({ label, onAdd }: { label: string; onAdd: (title: string) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get('title')).trim();
    if (!title) return;
    event.currentTarget.reset();
    onAdd(title);
  }
  return (
    <form onSubmit={submit} className="mt-6 flex flex-wrap items-end gap-3">
      <div className="min-w-60 flex-1">
        <TextField label={label} name="title" prose />
      </div>
      <Button type="submit" variant="quiet">
        Add song
      </Button>
    </form>
  );
}
