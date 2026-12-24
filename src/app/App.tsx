import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { SetupPage } from '../features/setup/SetupPage';
import { SpotifyCallback } from '../features/setup/SpotifyCallback';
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
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
