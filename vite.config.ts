import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Spotify rejects "localhost" redirect URIs, and the port must match the one registered in the Spotify app.
const address = { host: '127.0.0.1', port: 8888, strictPort: true };

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  server: address,
  preview: address,
  // .env.local holds personal test keys for scripts. Never load it into the app, the relay or a build.
  envDir: false,
  // The Content Security Policy doesn't allow data: fonts, so never inline them.
  build: { assetsInlineLimit: 0 },
});
