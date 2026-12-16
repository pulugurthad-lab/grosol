// Authentication helpers: password hashing, sessions, rate limiting, database setup.
// Runs on Cloudflare Workers (Web Crypto + D1). No third-party code.

const enc = new TextEncoder();
const ITERATIONS = 100000;          // Workers' maximum for PBKDF2
export const SESSION_DAYS = 30;
export const COOKIE = 'gro_session';

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

/* ---------- database ---------- */
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pass TEXT NOT NULL, created_at INTEGER NOT NULL, last_login INTEGER)',
  'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)',
  'CREATE TABLE IF NOT EXISTS rate (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL, test INTEGER NOT NULL, total REAL NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, created_at)',
  'CREATE TABLE IF NOT EXISTS clicks (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, user_id TEXT, store TEXT NOT NULL, query TEXT, tagged INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS idx_clicks_ts ON clicks (ts)',
  'CREATE TABLE IF NOT EXISTS seller_apps (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL, business TEXT NOT NULL, contact TEXT NOT NULL, phone TEXT NOT NULL, city TEXT NOT NULL, category TEXT NOT NULL, gstin TEXT, about TEXT)',
  'CREATE INDEX IF NOT EXISTS idx_seller_user ON seller_apps (user_id)'
];
let ready = null;
export async function ensureDb(env) {
  if (!env.DB) throw new Error('DB binding missing');
  if (!ready) ready = env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))).catch(e => { ready = null; throw e; });
  await ready;
}

/* ---------- encoding ---------- */
const b64 = bytes => btoa(String.fromCharCode(...bytes));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = bytes => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function sha256hex(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}

/* ---------- passwords ---------- */
async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}
export async function verifyPassword(password, stored) {
  const [alg, it, saltB64, hashB64] = String(stored).split('$');
  if (alg !== 'pbkdf2-sha256') return false;
  const iterations = Math.min(Number(it) || ITERATIONS, ITERATIONS);
  return safeEqual(await derive(password, unb64(saltB64), iterations), unb64(hashB64));
}
// Used so that "unknown email" takes as long as "wrong password".
let dummy = null;
export async function burnTime(password) { dummy = dummy || await hashPassword('not-a-real-password'); await verifyPassword(password, dummy); }

const COMMON = new Set(['password','password1','password123','12345678','123456789','1234567890','qwerty123','qwertyuiop','iloveyou','admin123','welcome1','welcome123','letmein123','abc12345','11111111','00000000','passw0rd','p@ssw0rd','india123','gro12345','changeme','monkey123','dragon123','football1','sunshine1']);
export function passwordProblems(pw, email = '', name = '') {
  const p = String(pw || ''), out = [];
  if (p.length < 8) out.push('at least 8 characters');
  if (p.length > 128) out.push('no more than 128 characters');
  if (!/[A-Za-z]/.test(p)) out.push('at least one letter');
  if (!/\d/.test(p)) out.push('at least one number');
  const low = p.toLowerCase(), local = String(email).split('@')[0].toLowerCase();
  if (COMMON.has(low)) out.push('not a commonly used password');
  if (local.length >= 4 && low.includes(local)) out.push('not contain your email name');
  if (/^(.)\1+$/.test(p)) out.push('not the same character repeated');
  return out;
}
export const cleanEmail = e => String(e || '').trim().toLowerCase();
export const validEmail = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/* ---------- sessions ---------- */
export function readCookie(request, name) {
  const m = (request.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
export const cookieString = (request, value, maxAge) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;

export async function createSession(env, userId) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256hex(token), userId, now, now + SESSION_DAYS * 86400).run();
  return token;
}
export async function getUser(request, env) {
  const token = readCookie(request, COOKIE);
  if (!token || !env.DB) return null;
  await ensureDb(env);
  return await env.DB.prepare('SELECT u.id AS id, u.email AS email, u.name AS name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await sha256hex(token), Math.floor(Date.now() / 1000)).first();
}
export async function requireUser(request, env) {
  let user = null;
  try { user = await getUser(request, env); } catch (e) { console.error('auth lookup failed', e.message); }
  return user || null;
}
export const loginRequired = () => json({ error: 'Please log in to continue.', code: 'login_required' }, 401);

/* ---------- request safety ---------- */
// Blocks cross-site form posts: JSON only, same origin, and a custom header a plain HTML form cannot send.
export function postAllowed(request) {
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) return false;
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return false;
  return request.headers.get('X-Requested-With') === 'gro';
}
export const clientIp = request => request.headers.get('CF-Connecting-IP') || 'unknown';

/* ---------- rate limiting (fixed window, stored in the database) ---------- */
export async function hit(env, key, limit, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare('SELECT count, reset_at FROM rate WHERE key = ?').bind(key).first();
  if (!row || row.reset_at <= now) {
    await env.DB.prepare('INSERT OR REPLACE INTO rate (key, count, reset_at) VALUES (?, 1, ?)').bind(key, now + windowSec).run();
    return { ok: true };
  }
  if (row.count >= limit) return { ok: false, retryAfter: row.reset_at - now };
  await env.DB.prepare('UPDATE rate SET count = count + 1 WHERE key = ?').bind(key).run();
  return { ok: true };
}
export const clearHits = (env, key) => env.DB.prepare('DELETE FROM rate WHERE key = ?').bind(key).run();
export const tooMany = s => json({ error: `Too many attempts. Try again in ${Math.ceil(s / 60)} minute(s).` }, 429, { 'Retry-After': String(s) });
