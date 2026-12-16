import { json, ensureDb, getUser, hit, clientIp } from '../../lib/auth.js';
import { buildStoreUrl, knownStores } from '../../lib/affiliate.js';

// GET /api/go?store=Amazon&q=product+name[&u=direct+store+link]
// Logs the click and sends the shopper to the store with your affiliate ID added.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const store = url.searchParams.get('store') || '', q = (url.searchParams.get('q') || '').slice(0, 150);
  const dest = buildStoreUrl(env, store, q, url.searchParams.get('u'));
  if (!dest) return json({ error: 'Unknown store.', known: knownStores() }, 400);
  try {
    if (env.DB) {
      await ensureDb(env);
      const rl = await hit(env, 'go:' + clientIp(request), 200, 3600);
      if (!rl.ok) return json({ error: 'Too many clicks. Please try again later.' }, 429);
      let user = null; try { user = await getUser(request, env); } catch { /* optional */ }
      const tagged = dest.includes('tag=') || dest.includes('affid=') || (env.AFFILIATE_TEMPLATE && dest.startsWith(env.AFFILIATE_TEMPLATE.split('{url}')[0])) ? 1 : 0;
      await env.DB.prepare('INSERT INTO clicks (ts, user_id, store, query, tagged) VALUES (?, ?, ?, ?, ?)')
        .bind(Math.floor(Date.now() / 1000), user ? user.id : null, store, q, tagged).run();
    }
  } catch (e) { console.error('click log failed', e.message); }
  return new Response(null, { status: 302, headers: { Location: dest, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer-when-downgrade', 'X-Robots-Tag': 'noindex' } });
}

// GET /api/clicks with "Authorization: Bearer <ADMIN_TOKEN>": clicks per store, last 30 days.
export async function clicksReport({ request, env }) {
  if (!env.ADMIN_TOKEN || !env.DB) return json({ error: 'Not found' }, 404);
  if (request.headers.get('Authorization') !== 'Bearer ' + env.ADMIN_TOKEN) return json({ error: 'Unauthorized' }, 401);
  await ensureDb(env);
  const since = Math.floor(Date.now() / 1000) - 30 * 86400;
  const rows = await env.DB.prepare('SELECT store, COUNT(*) AS clicks, SUM(tagged) AS tagged FROM clicks WHERE ts > ? GROUP BY store ORDER BY clicks DESC').bind(since).all();
  return json({ since_days: 30, stores: rows.results || [] });
}
