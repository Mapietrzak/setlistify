import type { ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router';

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

/** Header and main area shared by every page except the home page. */
export function Page({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <>
      <header className="mx-auto flex w-full max-w-3xl flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-6 pt-8">
        <Link to="/" className="font-display text-2xl font-bold tracking-wide uppercase">
          Setlistify
        </Link>
        <nav className="flex flex-wrap gap-x-6 gap-y-1">
          <HeaderLink to="/ready">Get ready</HeaderLink>
          <HeaderLink to="/shows">Find a show</HeaderLink>
          <HeaderLink to="/log">My shows</HeaderLink>
          <HeaderLink to="/playlists">Playlists</HeaderLink>
          <HeaderLink to="/setup">Setup</HeaderLink>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        {title && <h1 className="font-display text-5xl font-bold text-balance uppercase sm:text-6xl">{title}</h1>}
        {children}
      </main>
    </>
  );
}

function HeaderLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink to={to} className="text-ink-muted hover:text-ink aria-[current=page]:text-accent">
      {children}
    </NavLink>
  );
}
