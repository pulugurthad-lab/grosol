import { onRequestGet as health } from '../functions/api/health.js';
import { onRequestGet as search } from '../functions/api/search.js';
import { onRequestGet as compare } from '../functions/api/compare.js';
import { onRequestPost as orderPost, onRequestGet as orderGet } from '../functions/api/orders.js';
import { onRequestGet as details } from '../functions/api/details.js';
import { onRequestGet as go, clicksReport } from '../functions/api/go.js';
import * as sellers from '../functions/api/sellers.js';
import * as auth from '../lib/authRoutes.js';
import { json } from '../lib/auth.js';
import { assetlinks } from '../lib/assetlinks.js';

const routes = {
  'GET /api/health': health,
  'GET /api/search': search,
  'GET /api/compare': compare,
  'POST /api/orders': orderPost,
  'GET /api/orders': orderGet,
  'GET /api/orders/mine': orderGet,
  'GET /api/details': details,
  'POST /api/sellers/apply': sellers.apply,
  'GET /api/sellers/mine': sellers.mine,
  'GET /api/sellers': sellers.list,
  'GET /api/go': go,
  'GET /api/clicks': clicksReport,
  'POST /api/auth/signup': c => auth.signup(c.request, c.env),
  'POST /api/auth/login': c => auth.login(c.request, c.env),
  'POST /api/auth/logout': c => auth.logout(c.request, c.env),
  'GET /api/auth/me': c => auth.me(c.request, c.env),
  'POST /api/auth/password': c => auth.changePassword(c.request, c.env),
  'POST /api/auth/delete': c => auth.deleteAccount(c.request, c.env)
};

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/.well-known/assetlinks.json') {
      return new Response(JSON.stringify(assetlinks, null, 2), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
    }
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const handler = routes[`${request.method} ${pathname}`];
    if (!handler) return json({ error: 'Not found' }, 404);
    try {
      return await handler({ request, env, waitUntil: p => ctx.waitUntil(p) });
    } catch (e) {
      console.error('request failed:', pathname, e && e.message);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  }
};
