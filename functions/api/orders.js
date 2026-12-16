import { json } from '../../lib/search.js';

// Needs a KV namespace bound as ORDERS (see README). Optional secret ADMIN_TOKEN to list orders.
export async function onRequestPost({ request, env }) {
  if (!env.ORDERS) return json({ error: 'Order storage is not set up yet.' }, 500);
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
    qty: Math.min(20, Math.max(1, Math.floor(Number(i.qty) || 1))), link: String(i.link || '').slice(0, 500)
  }));
  if (clean.some(i => !(i.price > 0) || !i.title)) errs.push('items');
  if (errs.length) return json({ error: 'Please check: ' + [...new Set(errs)].join(', ') }, 400);

  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000;
  const id = 'GRO' + n;
  const total = clean.reduce((s, i) => s + i.price * i.qty, 0);
  // Prices come from the browser. Before buying from the store, re-check the live price,
  // and collect payment through a gateway (see README).
  await env.ORDERS.put('order:' + id, JSON.stringify({
    id, at: new Date().toISOString(), status: 'new', test: env.TEST_MODE !== 'false', name: String(b.name).slice(0, 100), phone: b.phone,
    address: { line: String(b.line).slice(0, 200), city: String(b.city).slice(0, 80), pin: b.pin },
    pay: String(b.pay || '').slice(0, 30), items: clean, total
  }));
  return json({ id, total });
}

// GET /api/orders with header "Authorization: Bearer <ADMIN_TOKEN>" lists the latest orders.
export async function onRequestGet({ request, env }) {
  if (!env.ADMIN_TOKEN || !env.ORDERS) return json({ error: 'Not found' }, 404);
  if (request.headers.get('Authorization') !== 'Bearer ' + env.ADMIN_TOKEN) return json({ error: 'Unauthorized' }, 401);
  const list = await env.ORDERS.list({ prefix: 'order:', limit: 100 });
  const orders = (await Promise.all(list.keys.map(k => env.ORDERS.get(k.name, 'json')))).filter(Boolean);
  orders.sort((a, b) => (a.at < b.at ? 1 : -1));
  return json({ orders });
}
