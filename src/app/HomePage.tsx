import { Link } from 'react-router';
import { EncoreBreak, PaperSetlist, SetlistSong } from '../components/PaperSetlist';
import { buttonStyles } from '../components/ui';
import { useSettings } from '../lib/storage/useSettings';

export function HomePage() {
  const { spotify, setlistfmKey } = useSettings();
  const ready = Boolean(spotify && setlistfmKey);

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-16 px-6 py-16 sm:px-10 lg:grid-cols-[1.3fr_1fr]">
      <div>
        <p className="font-display text-lg font-semibold tracking-[0.2em] text-accent uppercase">
          Explore · Track · Play
        </p>
        <h1 className="mt-3 font-display text-7xl leading-none font-bold uppercase sm:text-8xl xl:text-9xl">
          Setlistify
        </h1>
        <p className="mt-6 max-w-lg text-xl text-balance text-ink-muted sm:text-2xl">
          Turn a real concert setlist into a playlist you can play.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Link to="/setup" className={ready ? buttonStyles.quiet : buttonStyles.primary}>
            {ready ? 'Your setup' : 'Get set up'}
          </Link>
          <p className="text-ink-muted">Playlists are still in soundcheck.</p>
        </div>
      </div>
      <div className="flex justify-center px-4">
        <PaperSetlist title="Tonight">
          <SetlistSong position={1}>Find the band</SetlistSong>
          <SetlistSong position={2}>Pick the show</SetlistSong>
          <SetlistSong position={3}>Add the openers</SetlistSong>
          <SetlistSong position={4}>Match every song</SetlistSong>
          <SetlistSong state="skipped">Copy it by hand</SetlistSong>
          <EncoreBreak />
          <SetlistSong position={5} state="done">
            Playlist ready
          </SetlistSong>
        </PaperSetlist>
      </div>
    </main>
  );
}
