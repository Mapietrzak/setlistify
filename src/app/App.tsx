import { EncoreBreak, PaperSetlist, SetlistSong } from '../components/PaperSetlist';

export function App() {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip stage-lights">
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
          <p className="mt-8 inline-block rounded-lg border border-line px-4 py-2 text-ink-muted">
            Still in soundcheck. Nothing to try yet.
          </p>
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
      <footer className="px-6 py-6 text-center text-sm text-ink-muted">
        Setlist data from{' '}
        <a className="underline hover:text-ink" href="https://www.setlist.fm">
          setlist.fm
        </a>
        . Not affiliated with setlist.fm or Spotify.
      </footer>
    </div>
  );
}
