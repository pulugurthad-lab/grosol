import { json, requireUser, loginRequired, ensureDb, postAllowed, hit, tooMany } from '../../lib/auth.js';

// POST /api/orders          place an order (login required)
// GET  /api/orders/mine     the logged-in user's orders
// GET  /api/orders          all orders, with "Authorization: Bearer <ADMIN_TOKEN>"
export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env);
  if (!user) return loginRequired();
  if (!postAllowed(request)) return json({ error: 'Request blocked.' }, 403);
  await ensureDb(env);
  const rl = await hit(env, 'order:' + user.id, 20, 3600);
  if (!rl.ok) return tooMany(rl.retryAfter);
  if (Number(request.headers.get('content-length') || 0) > 50000) return json({ error: 'Order too large.' }, 413);
  let b; try { b = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  b = b || {};

  const errs = [];
  if (String(b.name || '').trim().length < 2) errs.push('name');
  if (!/^[6-9]\d{9}$/.test(String(b.phone || ''))) errs.push('phone');
  if (String(b.line || '').trim().length < 6) errs.push('line');
  if (String(b.city || '').trim().length < 2) errs.push('city');
  if (!/^\d{6}$/.test(String(b.pin || ''))) errs.push('pin');
  const items = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
  if (!items.length) errs.push('items');
  const clean = items.map(i => ({
    title: String(i.title || '').slice(0, 200), store: String(i.store || '').slice(0, 40), price: Number(i.price),
    qty: Math.min(20, Math.max(1, Math.floor(Number(i.qty) || 1))), link: String(i.link || '').slice(0, 500),
    options: String(i.options || '').slice(0, 120)
  }));
  if (clean.some(i => !(i.price > 0) || !i.title)) errs.push('items');
  if (errs.length) return json({ error: 'Please check: ' + [...new Set(errs)].join(', ') }, 400);

  const id = 'GRO' + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
  const total = clean.reduce((s, i) => s + i.price * i.qty, 0);
  // Prices come from the browser. Before buying from the store, re-check the live price,
  // and collect payment through a gateway (see README).
  await env.DB.prepare('INSERT INTO orders (id, user_id, created_at, status, test, total, data) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, Math.floor(Date.now() / 1000), 'new', env.TEST_MODE !== 'false' ? 1 : 0, total, JSON.stringify({
      name: String(b.name).slice(0, 100), phone: b.phone, pay: String(b.pay || '').slice(0, 30),
      address: { line: String(b.line).slice(0, 200), city: String(b.city).slice(0, 80), pin: b.pin }, items: clean })).run();
  return json({ id, total });
}

export async function onRequestGet({ request, env }) {
  const path = new URL(request.url).pathname;
  if (path.endsWith('/mine')) {
    const user = await requireUser(request, env);
    if (!user) return loginRequired();
    const rows = await env.DB.prepare('SELECT id, created_at, status, test, total, data FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').bind(user.id).all();
    return json({ orders: (rows.results || []).map(r => ({ id: r.id, at: r.created_at, status: r.status, test: !!r.test, total: r.total, ...JSON.parse(r.data) })) });
  }
  if (!env.ADMIN_TOKEN || !env.DB) return json({ error: 'Not found' }, 404);
  if (request.headers.get('Authorization') !== 'Bearer ' + env.ADMIN_TOKEN) return json({ error: 'Unauthorized' }, 401);
  await ensureDb(env);
  const rows = await env.DB.prepare('SELECT o.id, o.created_at, o.status, o.test, o.total, o.data, u.email AS email FROM orders o LEFT JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 200').all();
  return json({ orders: (rows.results || []).map(r => ({ id: r.id, at: r.created_at, status: r.status, test: !!r.test, total: r.total, email: r.email, ...JSON.parse(r.data) })) });
}
