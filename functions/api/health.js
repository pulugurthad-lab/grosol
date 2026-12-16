import { json } from '../../lib/search.js';

export const onRequestGet = ({ env }) =>
  json({ ok: true, provider: env.SERPAPI_KEY ? 'serpapi' : 'mock', testMode: env.TEST_MODE !== 'false', auth: true });
