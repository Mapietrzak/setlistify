import { Link } from 'react-router';
import { countLabel, formatDate, placeName } from '../../lib/format';
import type { Show } from '../../lib/setlistfm/parse';

interface TicketStubProps {
  show: Show;
  heading?: 'venue' | 'artist';
  /** Shown in place of the tour name. */
  note?: string;
}

/** A show as a torn ticket. The heading is the venue, or the artist in lists that mix artists. */
export function TicketStub({ show, heading = 'venue', note }: TicketStubProps) {
  return (
    <Link
      to={`/show/${show.id}`}
      className="group flex overflow-hidden rounded-lg border border-line bg-stage/70 hover:border-accent"
    >
      <span className="flex w-24 shrink-0 flex-col items-center justify-center border-r-2 border-dashed border-line py-4 font-display uppercase">
        <span className="text-lg leading-none text-accent">{formatDate(show.date, { month: 'short' })}</span>
        <span className="text-4xl leading-tight font-bold">{formatDate(show.date, { day: 'numeric' })}</span>
        <span className="leading-none text-ink-muted">{show.date.slice(0, 4)}</span>
      </span>
      <span className="min-w-0 flex-1 px-5 py-4">
        <span className="block font-display text-2xl leading-tight font-semibold group-hover:text-accent">
          {heading === 'venue' ? show.venue.name : show.artist.name}
        </span>
        <span className="block text-ink-muted">
          {heading === 'venue' ? placeName(show.venue) : `${show.venue.name}, ${placeName(show.venue)}`}
        </span>
        <span className="mt-1 block text-sm text-ink-muted">
          {[note ?? show.tour, show.songCount ? countLabel(show.songCount, 'song') : 'No songs listed yet']
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
    </Link>
  );
}
