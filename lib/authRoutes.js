import {
  json, ensureDb, hashPassword, verifyPassword, burnTime, passwordProblems, cleanEmail, validEmail, createSession, getUser,
  cookieString, COOKIE, SESSION_DAYS, sha256hex, readCookie, postAllowed, clientIp, hit, clearHits, tooMany, loginRequired
} from './auth.js';

const badRequest = (msg, extra = {}) => json({ error: msg, ...extra }, 400);
async function body(request) { try { return (await request.json()) || {}; } catch { return {}; } }
const publicUser = u => ({ id: u.id, name: u.name, email: u.email });

export async function signup(request, env) {
  if (!postAllowed(request)) return json({ error: 'Request blocked.' }, 403);
  await ensureDb(env);
  const ip = clientIp(request);
  const rl = await hit(env, 'signup:' + ip, 10, 3600);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const b = await body(request);
  const name = String(b.name || '').trim().replace(/\s+/g, ' '), email = cleanEmail(b.email), password = String(b.password || '');
  if (name.length < 2 || name.length > 80) return badRequest('Please enter your full name.', { field: 'name' });
  if (!validEmail(email)) return badRequest('Please enter a valid email address.', { field: 'email' });
  const problems = passwordProblems(password, email, name);
  if (problems.length) return badRequest('Your password needs: ' + problems.join(', ') + '.', { field: 'password', problems });

  const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (exists) return json({ error: 'An account with this email already exists. Please log in instead.', field: 'email' }, 409);

  const id = crypto.randomUUID(), now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare('INSERT INTO users (id, email, name, pass, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, email, name, await hashPassword(password), now, now).run();
  } catch (e) {
    return json({ error: 'An account with this email already exists. Please log in instead.', field: 'email' }, 409);
  }
  const token = await createSession(env, id);
  return json({ user: { id, name, email } }, 201, { 'Set-Cookie': cookieString(request, token, SESSION_DAYS * 86400) });
}

export async function login(request, env) {
  if (!postAllowed(request)) return json({ error: 'Request blocked.' }, 403);
  await ensureDb(env);
  const b = await body(request), email = cleanEmail(b.email), password = String(b.password || '');
  const ip = clientIp(request), keyEmail = `login:${ip}:${email}`;
  const r1 = await hit(env, keyEmail, 5, 900);
  if (!r1.ok) return tooMany(r1.retryAfter);
  const r2 = await hit(env, 'loginip:' + ip, 30, 900);
  if (!r2.ok) return tooMany(r2.retryAfter);
  if (!validEmail(email) || !password || password.length > 128) { await burnTime(password); return json({ error: 'Incorrect email or password.' }, 401); }

  const row = await env.DB.prepare('SELECT id, name, email, pass FROM users WHERE email = ?').bind(email).first();
  const ok = row ? await verifyPassword(password, row.pass) : (await burnTime(password), false);
  if (!ok) return json({ error: 'Incorrect email or password.' }, 401);

  await clearHits(env, keyEmail);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare('UPDATE users SET last_login = ? WHERE id = ?').bind(now, row.id).run();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run();
  const token = await createSession(env, row.id);
  return json({ user: publicUser(row) }, 200, { 'Set-Cookie': cookieString(request, token, SESSION_DAYS * 86400) });
}

export async function logout(request, env) {
  if (!postAllowed(request)) return json({ error: 'Request blocked.' }, 403);
  await ensureDb(env);
  const token = readCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256hex(token)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': cookieString(request, '', 0) });
}

export async function me(request, env) {
  const user = await getUser(request, env);
  return user ? json({ user: publicUser(user) }) : loginRequired();
}

export async function changePassword(request, env) {
  if (!postAllowed(request)) return json({ error: 'Request blocked.' }, 403);
  const user = await getUser(request, env);
  if (!user) return loginRequired();
  const rl = await hit(env, 'pw:' + user.id, 10, 900);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const b = await body(request), current = String(b.current || ''), next = String(b.next || '');
  const row = await env.DB.prepare('SELECT pass FROM users WHERE id = ?').bind(user.id).first();
  if (!row || !(await verifyPassword(current, row.pass))) return json({ error: 'Your current password is incorrect.', field: 'current' }, 400);
  const problems = passwordProblems(next, user.email, user.name);
  if (problems.length) return badRequest('Your new password needs: ' + problems.join(', ') + '.', { field: 'next', problems });
  await env.DB.prepare('UPDATE users SET pass = ? WHERE id = ?').bind(await hashPassword(next), user.id).run();
  // sign out every other device, keep this one
  const keep = await sha256hex(readCookie(request, COOKIE));
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, keep).run();
  return json({ ok: true });
}

export async function deleteAccount(request, env) {
  if (!postAllowed(request)) return json({ error: 'Request blocked.' }, 403);
  const user = await getUser(request, env);
  if (!user) return loginRequired();
  const rl = await hit(env, 'del:' + user.id, 5, 900);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const b = await body(request);
  const row = await env.DB.prepare('SELECT pass FROM users WHERE id = ?').bind(user.id).first();
  if (!row || !(await verifyPassword(String(b.password || ''), row.pass))) return json({ error: 'Your password is incorrect.', field: 'password' }, 400);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id)
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': cookieString(request, '', 0) });
}
