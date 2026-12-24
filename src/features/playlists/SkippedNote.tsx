import { countLabel } from '../../lib/format';

/** Says when something in a playlist can't be copied, so nothing goes missing quietly. */
export function SkippedNote({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p className="mt-4 text-ink-muted">
      {countLabel(count, 'item')} can't be copied: podcast episodes, files from your own computer, or songs no longer on
      Spotify.
    </p>
  );
}
