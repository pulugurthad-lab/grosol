import { requireUser, loginRequired, ensureDb, hit, tooMany } from '../../lib/auth.js';
import { config, fetchProductDetails, mockDetails, json } from '../../lib/search.js';

// GET /api/details?token=...  full product record: description, photos, more stores, options.
// Costs one search credit the first time a product is opened; the answer is then cached for a day.
export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  const user = await requireUser(request, env);
  if (!user) return loginRequired();
  await ensureDb(env);
  const rl = await hit(env, 'details:' + user.id, 40, 600);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const url = new URL(request.url);
  const token = (url.searchParams.get('token') || '').slice(0, 2000);
  if (!token) return json({ error: 'Missing product token.' }, 400);
  const cfg = config(env);

  const cache = globalThis.caches && caches.default;
  const keyHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const cacheKey = new Request(`${url.origin}/__cache/details?k=${keyHash}`);
  try { const hitRes = cache && await cache.match(cacheKey); if (hitRes) return hitRes; } catch { /* optional */ }

  try {
    const body = cfg.key ? await fetchProductDetails(token, cfg) : mockDetails(token.replace(/^mock:/, ''));
    const res = json(body, 200, { 'Cache-Control': 'private, max-age=86400' });
    try { if (cache) ctx.waitUntil(cache.put(cacheKey, res.clone())); } catch { /* ignore */ }
    return res;
  } catch (e) {
    console.error('details failed:', e.message);
    return json({ error: 'Could not load more details right now.' }, 502);
  }
}
