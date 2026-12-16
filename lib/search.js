// Shared search logic for the Pages Functions. Runs on Cloudflare Workers (no Node-only APIs).

export const DEFAULT_ALLOWED =
  'amazon,flipkart,nykaa,myntra,croma,tata cliq,tira,ajio,reliance digital,bigbasket,jiomart,decathlon,firstcry,hamleys,crossword,bookswagon,healthkart,1mg';

export function config(env) {
  return {
    key: env.SERPAPI_KEY || '',
    country: env.COUNTRY || 'in',
    lang: env.LANGUAGE || 'en',
    allowed: (env.ALLOWED_STORES || DEFAULT_ALLOWED).toLowerCase().split(',').map(s => s.trim()).filter(Boolean)
  };
}

/* ---------- providers ---------- */
export async function searchSerpApi(q, cfg) {
  const url = new URL('https://serpapi.com/search.json');
  url.search = new URLSearchParams({ engine: 'google_shopping', q, gl: cfg.country, hl: cfg.lang, api_key: cfg.key }).toString();
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('Search provider returned ' + r.status);
  const j = await r.json();
  return (j.shopping_results || []).map(x => ({
    title: x.title, source: x.source, price: x.extracted_price ?? x.price,
    link: x.link || x.product_link, image: x.thumbnail, rating: x.rating, reviews: x.reviews
  }));
}

function svgThumb(label, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="${color}"/><text x="120" y="130" font-size="22" font-family="sans-serif" text-anchor="middle" fill="#fff">${label.slice(0, 14).replace(/[<>&"]/g, '')}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// Offline sample results so everything can be tried before adding an API key.
export async function searchMock(q) {
  const stores = [['Amazon.in', 0], ['Flipkart', -60], ['Croma', 90], ['Tata CLiQ', 40], ['Nykaa', 20]];
  let seed = 0; for (const ch of q) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
  const base = 400 + (seed % 40) * 50;
  const words = q.trim().split(/\s+/).slice(0, 4).join(' ');
  const items = [`${words} (Pack of 1)`, `${words} Premium Edition`];
  const out = [];
  items.forEach((t, i) => stores.slice(0, 4 - (i % 2)).forEach(([s, d], j) => out.push({
    title: t[0].toUpperCase() + t.slice(1), source: s, price: base + i * 250 + d + j * 7,
    link: `https://example.com/${encodeURIComponent(s)}/${encodeURIComponent(t)}`,
    image: svgThumb(words, i ? '#7a2e8e' : '#1d4ed8'), rating: 4.1 + i / 10, reviews: 800 + seed
  })));
  return out;
}

/* ---------- normalising and grouping offers into products ---------- */
const STOP = new Set(['the', 'for', 'and', 'with', 'new', 'of', 'in', 'a', 'an', 'by', 'pack', 'combo']);
const norm = t => String(t).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = t => new Set(norm(t).split(' ').filter(w => w && !STOP.has(w)));
const nums = set => [...set].filter(w => /\d/.test(w)).sort().join(',');
function jaccard(a, b) { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); }

const NAMES = [['amazon', 'Amazon'], ['flipkart', 'Flipkart'], ['nykaa', 'Nykaa'], ['myntra', 'Myntra'], ['croma', 'Croma'],
  ['tata cliq', 'Tata CLiQ'], ['tatacliq', 'Tata CLiQ'], ['tira', 'Tira'], ['ajio', 'Ajio'], ['reliance digital', 'Reliance Digital'],
  ['bigbasket', 'BigBasket'], ['jiomart', 'JioMart'], ['decathlon', 'Decathlon'], ['firstcry', 'FirstCry'], ['hamleys', 'Hamleys'],
  ['crossword', 'Crossword'], ['bookswagon', 'Bookswagon'], ['healthkart', 'HealthKart'], ['1mg', 'Tata 1mg']];
function storeName(src) {
  const s = String(src || '').toLowerCase();
  for (const [k, v] of NAMES) if (s.includes(k)) return v;
  return String(src || 'Store').replace(/\.(in|com|co\.in)$/i, '');
}
const toPrice = p => typeof p === 'number' ? p : Number(String(p || '').replace(/[^0-9.]/g, ''));

export function buildProducts(raw, cfg) {
  const allowed = src => !cfg.allowed.length || cfg.allowed.some(a => String(src || '').toLowerCase().includes(a));
  const offers = raw.filter(r => r.title && allowed(r.source)).map(r => ({
    title: r.title, store: storeName(r.source), price: toPrice(r.price), link: r.link || '', image: r.image || '',
    rating: Number(r.rating) || 0, reviews: r.reviews || 0
  })).filter(o => o.price > 0);

  const groups = [];
  for (const o of offers) {
    const tk = tokens(o.title), nk = nums(tk);
    const g = groups.find(g => g.nk === nk && jaccard(g.tk, tk) >= 0.5);
    if (g) g.items.push(o); else groups.push({ tk, nk, items: [o] });
  }
  return groups.map(g => {
    const byStore = new Map();
    for (const o of g.items) if (!byStore.has(o.store) || o.price < byStore.get(o.store).price) byStore.set(o.store, o);
    const list = [...byStore.values()].sort((a, b) => a.price - b.price);
    return {
      id: 'p' + Math.abs([...norm(g.items[0].title)].reduce((h, c) => (h * 33 + c.charCodeAt(0)) | 0, 7)).toString(36),
      title: g.items[0].title, image: list.find(o => o.image)?.image || '',
      rating: Math.max(...g.items.map(o => o.rating)), reviews: Math.max(...g.items.map(o => Number(o.reviews) || 0)),
      offers: list.map(o => ({ store: o.store, price: o.price, link: o.link }))
    };
  }).sort((a, b) => b.offers.length - a.offers.length || a.offers[0].price - b.offers[0].price).slice(0, 12);
}

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
