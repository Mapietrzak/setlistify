import { handleSetlistfm } from './setlistfm';

export default {
  async fetch(request, env, ctx) {
    if (!new URL(request.url).pathname.startsWith('/api/setlistfm/')) {
      return Response.json({ error: 'not_found' }, { status: 404 });
    }
    return handleSetlistfm(request, {
      fetch: (url, init) => fetch(url, init),
      cache: caches.default,
      waitUntil: (promise) => ctx.waitUntil(promise),
      allowRequest: async (ip) => (await env.RELAY_LIMIT.limit({ key: ip })).success,
    });
  },
} satisfies ExportedHandler<Env>;
