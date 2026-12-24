import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { SongRow } from '../../components/SongChecklist';
import { AddSongForm, addRow, SongChecklist, toggleRow } from '../../components/SongChecklist';
import { Button } from '../../components/ui';
import { dateRange } from '../../lib/format';
import { localIsoDate } from '../../lib/setlistfm/client';
import type { Artist, Show } from '../../lib/setlistfm/parse';
import type { Estimate } from '../../lib/tracker/estimate';
import { forecastSetlist } from '../../lib/tracker/estimate';

/** Setlists older than this may say little about the next tour. */
const OLD_AFTER_DAYS = 180;

const LEVELS = [
  { label: 'Near-certain', share: 0.85 },
  { label: 'Likely', share: 0.5 },
  { label: 'Everything lately', share: 0 },
];

interface ForecastProps {
  artist: Artist;
  /** Their latest shows with setlists, newest first. */
  shows: Show[];
  /** Called with the ticked songs whenever they change. */
  onChange: (songs: SongRow[]) => void;
}

/** What an artist will probably play, for the user to adjust. */
export function Forecast({ artist, shows, onChange }: ForecastProps) {
  const [{ basis, songs }] = useState(() => forecastSetlist(shows));
  const [rows, setRows] = useState<SongRow[]>(() =>
    songs.map((song) => ({ ...song, sure: false, ticked: song.likely })),
  );

  // The page needs every act's songs for the playlist. Only a change of songs should tell it.
  useEffect(() => onChange(rows.filter((row) => row.ticked)), [rows]);

  const has = (row: SongRow, share: number) => row.playedAt === 0 || row.playedAt >= share * basis.length;
  const countAt = (share: number) => rows.filter((row) => has(row, share)).length;
  // Artists who play the same set every night don't need a choice.
  const levels = LEVELS.filter(
    ({ share }, index) => index === 0 || countAt(share) !== countAt(LEVELS[index - 1]!.share),
  );

  return (
    <>
      {basis.length > 0 ? (
        <>
          <Basis basis={basis} />
          {levels.length > 1 && (
            <div
              role="group"
              aria-label={`How much to include for ${artist.name}`}
              className="mt-4 flex flex-wrap gap-2"
            >
              {levels.map(({ label, share }) => (
                <Button
                  key={label}
                  variant="quiet"
                  className="aria-pressed:border-accent aria-pressed:text-accent"
                  aria-pressed={rows.every((row) => row.ticked === has(row, share))}
                  onClick={() => setRows(rows.map((row) => ({ ...row, ticked: has(row, share) })))}
                >
                  {label} ({countAt(share)})
                </Button>
              ))}
            </div>
          )}
          <SongChecklist
            rows={rows}
            showCount={basis.length}
            onToggle={(key) => setRows((current) => toggleRow(current, key))}
          />
        </>
      ) : (
        <>
          <p className="mt-2 text-lg text-ink-muted">
            setlist.fm has no setlists for {artist.name} yet. You can still add songs yourself.
          </p>
          {rows.length > 0 && (
            <SongChecklist
              rows={rows}
              showCount={0}
              onToggle={(key) => setRows((current) => toggleRow(current, key))}
            />
          )}
        </>
      )}
      <AddSongForm
        label="Add a song you're hoping for"
        onAdd={(title) => setRows((current) => addRow(current, title, artist.name))}
      />
    </>
  );
}

function Basis({ basis }: { basis: Estimate['basis'] }) {
  const latest = basis.at(-1)!;
  const daysAgo = (Date.parse(localIsoDate()) - Date.parse(latest.date)) / 86_400_000;
  return (
    <p className="mt-2 text-lg text-ink-muted">
      From their latest {basis.length === 1 ? 'show' : `${basis.length} shows`} with a setlist,{' '}
      {dateRange(basis[0]!.date, latest.date)}.{' '}
      {daysAgo > OLD_AFTER_DAYS && "That's a while ago, so a new tour could be quite different. "}
      <Link to={`/show/${latest.id}`} className="text-accent underline underline-offset-3 hover:text-ink">
        Use their latest show instead
      </Link>
    </p>
  );
}
