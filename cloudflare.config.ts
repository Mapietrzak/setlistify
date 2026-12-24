import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'setlistify',
    compatibilityDate: '2026-12-01',
    entrypoint,
    assets: {
      notFoundHandling: 'single-page-application',
      // Only the relay uses the Worker. Everything else is a free static request.
      runWorkerFirst: ['/api/*'],
    },
    env: {
      // setlist.fm allows each key 2 requests a second.
      RELAY_LIMIT: bindings.rateLimit({ namespace: '1001', simple: { limit: 120, period: 60 } }),
    },
    // Requests carry users' setlist.fm keys, so don't keep request logs.
    observability: { enabled: false },
  },
});
