import { onRequestGet as health } from '../functions/api/health.js';
import { onRequestGet as search } from '../functions/api/search.js';
import { onRequestPost as orderPost, onRequestGet as orderList } from '../functions/api/orders.js';
import { onRequestGet as compare } from '../functions/api/compare.js';
import { json } from '../lib/search.js';

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const c = { request, env, waitUntil: p => ctx.waitUntil(p) };
    const m = request.method;

    if (pathname === '/api/health' && m === 'GET') return health(c);
    if (pathname === '/api/search' && m === 'GET') return search(c);
    if (pathname === '/api/compare' && m === 'GET') return compare(c);
    if (pathname === '/api/orders' && m === 'POST') return orderPost(c);
    if (pathname === '/api/orders' && m === 'GET') return orderList(c);
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);

    return env.ASSETS.fetch(request);
  }
};
