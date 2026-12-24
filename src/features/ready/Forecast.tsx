import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { SongRow } from '../../components/SongChecklist';
import { AddSongForm, addRow, SongChecklist, toggleRow } from '../../components/SongChecklist';
import { Button } from '../../components/ui';
import { countLabel, dateRange, formatDate } from '../../lib/format';
import { localIsoDate } from '../../lib/setlistfm/client';
import type { Artist, Show } from '../../lib/setlistfm/parse';
import { findNewSongs } from '../../lib/spotify/newSongs';
import { useSettings } from '../../lib/storage/useSettings';
import type { EstimatedSong, Forecast as ForecastResult } from '../../lib/tracker/estimate';
import { forecastSetlist } from '../../lib/tracker/estimate';
import { useAsync } from '../../lib/useAsync';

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
  /** The tour the user's show is part of, if known. */
  tour?: string;
  /** Called with the ticked songs whenever they change. */
  onChange: (songs: SongRow[]) => void;
}

/** What an artist will probably play, for the user to adjust. */
export function Forecast({ artist, shows, tour, onChange }: ForecastProps) {
  const [forecast] = useState(() => forecastSetlist(shows, tour));
  const { basis, songs, earlier } = forecast;
  const [rows, setRows] = useState<SongRow[]>(() => songs.map((song) => toRow(song, song.likely)));
  const [extras, setExtras] = useState<SongRow[]>(() => earlier.map((song) => ({ ...toRow(song, false), note: '' })));
  const newSongs = useNewSongs(artist, forecast);
  const listed = new Set([...rows, ...extras].map(({ key }) => key));
  const [tickedNew, setTickedNew] = useState<string[]>([]);
  const newRows = newSongs
    .filter(({ key }) => !listed.has(key))
    .map(({ key, title, release }): SongRow => ({
      key,
      title,
      coverOf: null,
      sure: false,
      ticked: tickedNew.includes(key),
      playedAt: 0,
      note: release,
    }));

  // The page needs every act's songs for the playlist. Only a change of songs should tell it.
  useEffect(() => onChange([...rows, ...extras, ...newRows].filter((row) => row.ticked)), [rows, extras, tickedNew]);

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
          <Basis forecast={forecast} />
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
          {newRows.length > 0 && (
            <>
              <h3 className="mt-8 font-display text-2xl font-semibold">Released since</h3>
              <p className="mt-1 text-ink-muted">
                New on Spotify since their show on {formatDate(basis.at(-1)!.date)}. Tick any you want to learn.
              </p>
              <SongChecklist
                rows={newRows}
                showCount={0}
                onToggle={(key) =>
                  setTickedNew((current) =>
                    current.includes(key) ? current.filter((other) => other !== key) : [...current, key],
                  )
                }
              />
            </>
          )}
          {extras.length > 0 && (
            <>
              <h3 className="mt-8 font-display text-2xl font-semibold">Before this tour</h3>
              <p className="mt-1 text-ink-muted">Played at the shows just before it, but not on this tour so far.</p>
              <SongChecklist
                rows={extras}
                showCount={0}
                onToggle={(key) => setExtras((current) => toggleRow(current, key))}
              />
            </>
          )}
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

function toRow(song: EstimatedSong, ticked: boolean): SongRow {
  return { ...song, sure: false, ticked };
}

/** Songs released since the latest show. Only an extra, so without Spotify or after an error there are none. */
function useNewSongs(artist: Artist, { basis, songs }: ForecastResult) {
  const { spotify } = useSettings();
  const after = basis.at(-1)?.date;
  const { data } = useAsync(spotify && after ? `new:${artist.mbid}:${after}` : '', async () => {
    if (!spotify || !after) return [];
    const own = songs.filter((song) => !song.coverOf).toSorted((a, b) => b.playedAt - a.playedAt);
    return findNewSongs(
      artist.name,
      own.map(({ title }) => title),
      after,
      localIsoDate(),
    );
  });
  return data ?? [];
}

function Basis({ forecast: { basis, justStarted, unknownTour } }: { forecast: ForecastResult }) {
  const latest = basis.at(-1)!;
  const daysAgo = (Date.parse(localIsoDate()) - Date.parse(latest.date)) / 86_400_000;
  return (
    <>
      {unknownTour && (
        <p className="mt-2 text-lg">
          This looks like a new tour ({unknownTour}) without a full setlist yet, so this is based on the shows before
          it.
        </p>
      )}
      <p className="mt-2 text-lg text-ink-muted">
        From their latest {basis.length === 1 ? 'show' : countLabel(basis.length, 'show')}{' '}
        {justStarted ? `on a tour that's just started (${justStarted})` : 'with a setlist'},{' '}
        {dateRange(basis[0]!.date, latest.date)}.{' '}
        {daysAgo > OLD_AFTER_DAYS && !unknownTour && "That's a while ago, so a new tour could be quite different. "}
        <Link to={`/show/${latest.id}`} className="text-accent underline underline-offset-3 hover:text-ink">
          Use their latest show instead
        </Link>
      </p>
    </>
  );
}
