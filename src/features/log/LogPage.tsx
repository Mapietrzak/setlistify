import type { ButtonHTMLAttributes } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { Page } from '../../app/Layout';
import { buttonStyles, ExternalLink } from '../../components/ui';
import { countLabel, formatDate } from '../../lib/format';
import { localIsoDate } from '../../lib/setlistfm/client';
import type { Night } from '../../lib/storage/showLog';
import { forgetSkippedSongs, forgetYearPlaylist, removeNight } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';
import type { LoadedShows, Recap, Tally } from '../../lib/tracker/year';
import { newSongs, recapOf } from '../../lib/tracker/year';
import { LoadError } from '../shows/Status';
import { TicketStub } from '../shows/TicketStub';
import { AddShows } from './AddShows';
import { ComingUp } from './ComingUp';
import { useShows } from './useShows';

/** The user's show log, a year at a time. */
export function LogPage() {
  const { nights } = useShowLog();
  const years = [...new Set(nights.map((night) => night.date.slice(0, 4)))].reverse();
  const year = useParams().year ?? years[0];

  return (
    <Page title="My shows">
      <ComingUp />
      {years.length > 1 && (
        <nav aria-label="Years" className="mt-6 flex flex-wrap gap-x-6 gap-y-2 font-display text-2xl font-semibold">
          {years.map((item) => (
            <NavLink
              key={item}
              to={`/log/${item}`}
              className={item === year ? 'text-accent' : 'text-ink-muted hover:text-ink'}
            >
              {item}
            </NavLink>
          ))}
        </nav>
      )}
      {year && years.includes(year) ? (
        <Year key={year} year={year} nights={nights.filter((night) => night.date.startsWith(year))} />
      ) : (
        <div className="mt-6 max-w-xl text-lg text-ink-muted">
          <p className="mb-6">
            {year ? `No shows logged for ${year}. ` : 'Nothing here yet. '}
            Find a show you went to and press “I was there”. Its songs can then go into a playlist that grows all year.
          </p>
          <Link to="/shows" className={buttonStyles.primary}>
            Find a show
          </Link>
        </div>
      )}
      <AddShows />
    </Page>
  );
}

function Year({ year, nights }: { year: string; nights: Night[] }) {
  const { shows, errors, done, total, loading, retry } = useShows(nights);
  const isOver = localIsoDate().slice(0, 4) > year;

  return (
    <>
      {loading ? (
        <div className="mt-8">
          <p role="status" className="text-lg text-ink-muted">
            Loading setlists… {done} of {total}
          </p>
          <progress aria-label="Setlists loaded" className="mt-3 h-2 w-full accent-accent" max={total} value={done} />
        </div>
      ) : (
        <>
          {errors.size > 0 && (
            <LoadError
              message={`${countLabel(errors.size, 'setlist')} didn't load, so the numbers below are incomplete.`}
              onRetry={retry}
            />
          )}
          <RecapPanel title={isOver ? `Your ${year}` : `${year} so far`} recap={recapOf(nights, shows)} />
          <PlaylistPanel year={year} nights={nights} shows={shows} />
        </>
      )}

      <h2 className="mt-12 font-display text-3xl font-semibold">Shows</h2>
      <ul className="mt-4 space-y-4">
        {nights.toReversed().map((night) => (
          <NightItem key={night.id} night={night} shows={shows} error={errors.get(night.id)} />
        ))}
      </ul>
    </>
  );
}

function RecapPanel({ title, recap }: { title: string; recap: Recap }) {
  const stats = [
    [recap.nights, 'show'],
    [recap.artists, 'artist'],
    [recap.venues, 'venue'],
    [recap.songs, 'song'],
  ] as const;
  return (
    <section className="mt-8">
      <h2 className="font-display text-3xl font-semibold">{title}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stats.map(([count, noun]) => (
          <div key={noun} className="flex flex-col-reverse rounded-xl border border-line bg-stage/70 px-5 py-4">
            <dt className="text-ink-muted">{count === 1 ? noun : `${noun}s`}</dt>
            <dd className="font-display text-5xl font-bold text-accent">{count}</dd>
          </div>
        ))}
      </dl>
      {recap.estimatedSongs > 0 && (
        <p className="mt-3 text-ink-muted">
          {recap.estimatedSongs} of those songs {recap.estimatedSongs === 1 ? 'is' : 'are'} estimated from nearby shows.
        </p>
      )}
      <div className="mt-6 grid gap-8 sm:grid-cols-2">
        <TallyList title="Heard most" verb="heard" tallies={recap.repeats} />
        <TallyList title="Seen most" verb="seen" tallies={recap.repeatArtists} />
      </div>
    </section>
  );
}

function TallyList({ title, verb, tallies }: { title: string; verb: string; tallies: Tally[] }) {
  if (tallies.length === 0) return null;
  return (
    <div>
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      <ol className="mt-2 max-h-72 space-y-2 overflow-y-auto">
        {tallies.map(({ key, name, detail, count, estimated }) => (
          <li key={key} className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 wrap-break-word">
              {name} {detail && <span className="text-sm text-ink-muted">{detail}</span>}
            </span>
            <span className="shrink-0 text-sm text-ink-muted">
              {verb} {count} times{estimated > 0 && ` (${estimated} estimated)`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function PlaylistPanel({ year, nights, shows }: { year: string; nights: Night[]; shows: LoadedShows }) {
  const playlist = useShowLog().playlists[year];
  const waiting = newSongs(nights, shows, playlist?.songs ?? {}).reduce((sum, { songs }) => sum + songs.length, 0);
  const skipped = Object.values(playlist?.songs ?? {}).filter((uri) => uri === null).length;

  function startOver() {
    const question = `Make a new ${year} playlist from scratch? The current one stays on Spotify until you delete it there.`;
    if (window.confirm(question)) forgetYearPlaylist(year);
  }

  return (
    <section className="mt-10 rounded-xl border border-line bg-stage/70 p-6">
      <h2 className="font-display text-3xl font-semibold">{year} setlists</h2>
      <p className="mt-2 text-lg text-ink-muted">
        {waiting > 0
          ? `${countLabel(waiting, 'song')} ${playlist ? 'to add from your shows' : 'from your shows, each one once'}.`
          : playlist
            ? 'Your playlist is up to date.'
            : 'None of these shows have songs listed yet. Check back in a few days.'}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        {waiting > 0 && (
          <Link to={`/log/${year}/playlist`} className={buttonStyles.primary}>
            {playlist ? 'Add new songs' : 'Create the playlist'}
          </Link>
        )}
        {playlist && <ExternalLink href={playlist.url}>Open in Spotify</ExternalLink>}
      </div>
      {playlist && (
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {skipped > 0 && (
            <TextButton onClick={() => forgetSkippedSongs(year)}>
              Look again at {countLabel(skipped, 'skipped song')}
            </TextButton>
          )}
          <TextButton onClick={startOver}>Start a new playlist</TextButton>
        </div>
      )}
    </section>
  );
}

function NightItem({ night, shows, error }: { night: Night; shows: LoadedShows; error: string | undefined }) {
  const show = shows.get(night.id);
  const others = night.others.flatMap((id) => shows.get(id)?.artist.name ?? []);
  const date = formatDate(night.date);
  const acts = [night.id, ...night.others].flatMap((id) => shows.get(id) ?? []);
  const empty = acts.filter((act) => act.songCount === 0).map((act) => act.artist.name);
  const updated = acts.filter((act) => act.hasOfficial).map((act) => act.artist.name);
  return (
    <li>
      {show ? (
        <TicketStub show={show} heading="artist" note={others.length ? `with ${others.join(', ')}` : undefined} />
      ) : (
        <p className="rounded-lg border border-line bg-stage/70 px-5 py-4 text-ink-muted">
          {date}: {error ?? 'loading…'}
        </p>
      )}
      <div className="mt-1 flex flex-wrap justify-end gap-x-6 gap-y-1 text-sm">
        {empty.length > 0 && (
          <Link to={`/show/${night.id}`} className="mr-auto text-accent underline underline-offset-3 hover:text-ink">
            Fill in the songs for {empty.join(', ')}
          </Link>
        )}
        {updated.length > 0 && (
          <Link to={`/show/${night.id}`} className="mr-auto text-success underline underline-offset-3 hover:text-ink">
            setlist.fm now has the songs for {updated.join(', ')}
          </Link>
        )}
        <TextButton
          aria-label={`Remove ${show?.artist.name ?? 'the show'} on ${date}`}
          onClick={() => {
            if (window.confirm('Remove this show from your log? Songs already in your playlist stay there.')) {
              removeNight(night.id);
            }
          }}
        >
          Remove
        </TextButton>
      </div>
    </li>
  );
}

function TextButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="cursor-pointer text-ink-muted underline underline-offset-3 hover:text-ink"
      {...props}
    />
  );
}
