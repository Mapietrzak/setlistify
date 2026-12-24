import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AddActPage } from '../features/fill/AddActPage';
import { FillPage } from '../features/fill/FillPage';
import { LogPage } from '../features/log/LogPage';
import { YearPlaylistPage } from '../features/log/YearPlaylistPage';
import { PlaylistPage } from '../features/playlist/PlaylistPage';
import { CombinePage } from '../features/playlists/CombinePage';
import { PlaylistAccess } from '../features/playlists/PlaylistAccess';
import { PlaylistsPage } from '../features/playlists/PlaylistsPage';
import { SplitPage } from '../features/playlists/SplitPage';
import { ReadyPage } from '../features/ready/ReadyPage';
import { ReadySearchPage } from '../features/ready/ReadySearchPage';
import { SetupPage } from '../features/setup/SetupPage';
import { SpotifyCallback } from '../features/setup/SpotifyCallback';
import { ArtistPage } from '../features/shows/ArtistPage';
import { ArtistSearchPage } from '../features/shows/ArtistSearchPage';
import { RequireKey } from '../features/shows/RequireKey';
import { ShowPage } from '../features/shows/ShowPage';
import { HomePage } from './HomePage';
import { Layout } from './Layout';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="setup" element={<SetupPage />} />
          <Route path="callback" element={<SpotifyCallback />} />
          <Route element={<PlaylistAccess />}>
            <Route path="playlists" element={<PlaylistsPage />} />
            <Route path="playlists/combine" element={<CombinePage />} />
            <Route path="playlists/:id/split" element={<SplitPage />} />
          </Route>
          <Route element={<RequireKey />}>
            <Route path="ready" element={<ReadySearchPage />} />
            <Route path="ready/:mbid" element={<ReadyPage />} />
            <Route path="shows" element={<ArtistSearchPage />} />
            <Route path="artist/:mbid" element={<ArtistPage />} />
            <Route path="show/:id" element={<ShowPage />} />
            <Route path="show/:id/fill" element={<FillPage />} />
            <Route path="show/:id/add-act" element={<AddActPage />} />
            <Route path="show/:id/playlist" element={<PlaylistPage />} />
            <Route path="log/:year?" element={<LogPage />} />
            <Route path="log/:year/playlist" element={<YearPlaylistPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
