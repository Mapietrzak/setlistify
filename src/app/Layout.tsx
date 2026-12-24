import { Link, Outlet } from 'react-router';

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip stage-lights">
      <Outlet />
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

export function Header() {
  return (
    <header className="mx-auto w-full max-w-3xl px-6 pt-8">
      <Link to="/" className="font-display text-2xl font-bold tracking-wide uppercase">
        Setlistify
      </Link>
    </header>
  );
}
