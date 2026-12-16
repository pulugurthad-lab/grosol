import { requireUser, loginRequired, ensureDb, hit, tooMany } from '../../lib/auth.js';
import { config, searchSerpApi, searchMock, matchingOffers, json } from '../../lib/search.js';

// GET /api/compare?title=...  finds more stores selling the same product (costs one search).
export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  const user = await requireUser(request, env);
  if (!user) return loginRequired();
  await ensureDb(env);
  const rl = await hit(env, 'compare:' + user.id, 60, 600);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const url = new URL(request.url);
  const title = (url.searchParams.get('title') || '').trim().slice(0, 150);
  if (!title) return json({ error: 'Missing product title.' }, 400);

  const cfg = config(env);
  const cache = globalThis.caches && caches.default;
  const cacheKey = new Request(`${url.origin}/__cache/compare?t=${encodeURIComponent(title.toLowerCase())}`);
  try { const hit = cache && await cache.match(cacheKey); if (hit) return hit; } catch { /* optional */ }

  try {
    const raw = cfg.key ? await searchSerpApi(title, cfg) : await searchMock(title);
    const res = json(matchingOffers(title, raw, cfg), 200, { 'Cache-Control': 'public, max-age=600' });
    try { if (cache) ctx.waitUntil(cache.put(cacheKey, res.clone())); } catch { /* ignore */ }
    return res;
  } catch (e) {
    console.error('compare failed:', e.message);
    return json({ error: 'Could not find more stores right now.' }, 502);
  }
}
