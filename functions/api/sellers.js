import { json, requireUser, loginRequired, ensureDb, postAllowed, hit, tooMany } from '../../lib/auth.js';

const CATEGORIES = ['Fashion & Accessories', 'Jewellery', 'Beauty & Personal Care', 'Electronics & Gadgets', 'Home & Kitchen', 'Grocery & Food', 'Toys & Kids', 'Books & Stationery', 'Sports & Fitness', 'Health & Wellness', 'Other'];

// POST /api/sellers/apply   a logged-in user asks to sell on GRO Commerce
export async function apply({ request, env }) {
  const user = await requireUser(request, env);
  if (!user) return loginRequired();
  if (!postAllowed(request)) return json({ error: 'Request blocked.' }, 403);
  await ensureDb(env);
  const rl = await hit(env, 'seller:' + user.id, 5, 3600);
  if (!rl.ok) return tooMany(rl.retryAfter);
  let b; try { b = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  b = b || {};
  const t = (v, n) => String(v || '').trim().slice(0, n);
  const business = t(b.business, 120), contact = t(b.contact, 80), phone = t(b.phone, 15), city = t(b.city, 80),
    category = t(b.category, 60), gstin = t(b.gstin, 15).toUpperCase(), about = t(b.about, 600);
  const errs = [];
  if (business.length < 2) errs.push('business name');
  if (contact.length < 2) errs.push('your name');
  if (!/^[6-9]\d{9}$/.test(phone)) errs.push('a 10-digit mobile number');
  if (city.length < 2) errs.push('city');
  if (!CATEGORIES.includes(category)) errs.push('what you sell');
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin)) errs.push('a valid GSTIN (or leave it blank)');
  if (errs.length) return json({ error: 'Please check: ' + errs.join(', ') + '.' }, 400);
  const open = await env.DB.prepare("SELECT id FROM seller_apps WHERE user_id = ? AND status IN ('new','review')").bind(user.id).first();
  if (open) return json({ error: 'You already have an application in progress. We will contact you soon.' }, 409);
  await env.DB.prepare('INSERT INTO seller_apps (user_id, created_at, status, business, contact, phone, city, category, gstin, about) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(user.id, Math.floor(Date.now() / 1000), 'new', business, contact, phone, city, category, gstin || null, about || null).run();
  return json({ ok: true });
}

// GET /api/sellers/mine   status of my application
export async function mine({ request, env }) {
  const user = await requireUser(request, env);
  if (!user) return loginRequired();
  await ensureDb(env);
  const row = await env.DB.prepare('SELECT status, business, created_at FROM seller_apps WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').bind(user.id).first();
  return json({ application: row || null, categories: CATEGORIES });
}

// GET /api/sellers  (admin) all applications
export async function list({ request, env }) {
  if (!env.ADMIN_TOKEN || !env.DB) return json({ error: 'Not found' }, 404);
  if (request.headers.get('Authorization') !== 'Bearer ' + env.ADMIN_TOKEN) return json({ error: 'Unauthorized' }, 401);
  await ensureDb(env);
  const rows = await env.DB.prepare('SELECT s.*, u.email AS email FROM seller_apps s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 200').all();
  return json({ applications: rows.results || [] });
}
