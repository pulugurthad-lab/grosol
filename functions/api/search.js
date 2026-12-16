import { requireUser, loginRequired, ensureDb, hit, tooMany } from '../../lib/auth.js';
import { config, searchSerpApi, searchMock, buildProducts, json } from '../../lib/search.js';

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  const user = await requireUser(request, env);
  if (!user) return loginRequired();
  await ensureDb(env);
  const rl = await hit(env, 'search:' + user.id, 60, 600);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  if (!q) return json({ error: 'Type something to search.' }, 400);

  const cfg = config(env);
  const cache = globalThis.caches && caches.default;
  const cacheKey = new Request(`${url.origin}/__cache/search?q=${encodeURIComponent(q.toLowerCase())}`);
  try { const hit = cache && await cache.match(cacheKey); if (hit) return hit; } catch { /* cache is optional */ }

  try {
    const raw = cfg.key ? await searchSerpApi(q, cfg) : await searchMock(q);
    const body = { query: q, provider: cfg.key ? 'serpapi' : 'mock', products: buildProducts(raw, cfg) };
    const res = json(body, 200, { 'Cache-Control': 'public, max-age=600' });
    try { if (cache) ctx.waitUntil(cache.put(cacheKey, res.clone())); } catch { /* ignore */ }
    return res;
  } catch (e) {
    console.error('search failed:', e.message);
    return json({ error: 'Could not reach the stores right now. Please try again.' }, 502);
  }
}
