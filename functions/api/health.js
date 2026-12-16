import { json } from '../../lib/search.js';

// Reports which settings the site can see (true or false only; the values themselves are never shown).
export const onRequestGet = ({ env }) =>
  json({
    ok: true, provider: env.SERPAPI_KEY ? 'serpapi' : 'mock', testMode: env.TEST_MODE !== 'false', auth: true,
    affiliate: { amazon: !!env.AMAZON_TAG, flipkart: !!env.FLIPKART_AFFID, wrapper: !!(env.AFFILIATE_TEMPLATE && env.AFFILIATE_TEMPLATE.includes('{url}')) }
  });
