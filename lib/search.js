// Shared search logic for the Pages Functions. Runs on Cloudflare Workers (no Node-only APIs).

export const DEFAULT_ALLOWED =
  'amazon,flipkart,nykaa,myntra,croma,tata cliq,tira,ajio,reliance digital,bigbasket,jiomart,decathlon,firstcry,hamleys,crossword,bookswagon,healthkart,1mg,caratlane,bluestone,tanishq,giva,voylla,melorra,palmonas,fnp,ferns n petals,igp,pharmeasy,apollo,netmeds,blinkit,zepto,instamart,swiggy,dmart,country delight,licious';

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
    pid: x.product_id, title: x.title, source: x.source, price: x.extracted_price ?? x.price,
    link: x.link || x.product_link, image: x.thumbnail, rating: x.rating, reviews: x.reviews, delivery: x.delivery,
    thumbs: Array.isArray(x.thumbnails) ? x.thumbnails : [], snippet: x.snippet, ext: Array.isArray(x.extensions) ? x.extensions : [],
    token: x.immersive_product_page_token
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
    image: svgThumb(words, i ? '#7a2e8e' : '#1d4ed8'), rating: 4.1 + i / 10, reviews: 800 + seed,
    snippet: `${t} with sample description text.`, ext: ['Free delivery'], token: 'mock:' + t
  })));
  return out;
}

/* ---------- normalising and grouping offers into products ---------- */
const STOP = new Set(['the', 'for', 'and', 'with', 'new', 'of', 'in', 'a', 'an', 'by', 'pack', 'combo', 'online', 'buy', 'best', 'price']);
const GENDER = { men: 'm', mens: 'm', man: 'm', male: 'm', women: 'w', womens: 'w', woman: 'w', ladies: 'w', female: 'w', girls: 'k', girl: 'k', boys: 'k', boy: 'k', kids: 'k', kid: 'k' };
const norm = t => String(t).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = t => new Set(norm(t).split(' ').filter(w => w && !STOP.has(w)));
const numSet = set => new Set([...set].filter(w => /\d/.test(w)).map(w => w.match(/\d+(\.\d+)?/)[0]));
const genderSet = set => new Set([...set].filter(w => GENDER[w]).map(w => GENDER[w]));

// Same product? Strong signal: same Google product id. Otherwise titles must share most words,
// agree on model numbers (141 vs 161 are different) and on gender (men vs women).
function similar(a, b) {
  const small = a.size <= b.size ? a : b, big = small === a ? b : a;
  if (small.size < 2) return false;
  let inter = 0; for (const x of small) if (big.has(x)) inter++;
  if (inter < 2 || inter / small.size < 0.6) return false;
  const na = numSet(a), nb = numSet(b);
  if (na.size && nb.size) { const [s1, l1] = na.size <= nb.size ? [na, nb] : [nb, na]; for (const x of s1) if (!l1.has(x)) return false; }
  const ga = genderSet(a), gb = genderSet(b);
  if (ga.size && gb.size && [...ga].some(x => !gb.has(x)) && [...gb].some(x => !ga.has(x))) return false;
  return true;
}

const NAMES = [['flipkart minutes', 'Flipkart Minutes'], ['amazon fresh', 'Amazon Fresh'], ['amazon now', 'Amazon Now'], ['dmart', 'DMart Ready'], ['country delight', 'Country Delight'], ['licious', 'Licious'], ['amazon', 'Amazon'], ['flipkart', 'Flipkart'], ['nykaa', 'Nykaa'], ['myntra', 'Myntra'], ['croma', 'Croma'],
  ['tata cliq', 'Tata CLiQ'], ['tatacliq', 'Tata CLiQ'], ['tira', 'Tira'], ['ajio', 'Ajio'], ['reliance digital', 'Reliance Digital'],
  ['bigbasket', 'BigBasket'], ['jiomart', 'JioMart'], ['decathlon', 'Decathlon'], ['firstcry', 'FirstCry'], ['hamleys', 'Hamleys'],
  ['crossword', 'Crossword'], ['bookswagon', 'Bookswagon'], ['healthkart', 'HealthKart'], ['1mg', 'Tata 1mg'],
  ['caratlane', 'CaratLane'], ['bluestone', 'BlueStone'], ['tanishq', 'Tanishq'], ['giva', 'GIVA'], ['voylla', 'Voylla'],
  ['melorra', 'Melorra'], ['palmonas', 'Palmonas'],
  ['ferns n petals', 'Ferns N Petals'], ['fnp', 'Ferns N Petals'], ['igp', 'IGP'], ['pharmeasy', 'PharmEasy'], ['apollo', 'Apollo Pharmacy'],
  ['netmeds', 'Netmeds'], ['blinkit', 'Blinkit'], ['zepto', 'Zepto'], ['instamart', 'Swiggy Instamart'], ['swiggy', 'Swiggy Instamart']];

// Does the store's own delivery text promise delivery within about a day?
export const isFast = t => /(today|tomorrow|same[- ]?day|next[- ]?day|overnight|within 24|\b\d+\s?(min|mins|minutes|hour|hours|hr|hrs)\b)/i.test(String(t || ''));
function storeName(src) {
  const s = String(src || '').toLowerCase();
  for (const [k, v] of NAMES) if (s.includes(k)) return v;
  return String(src || 'Store').replace(/\.(in|com|co\.in)$/i, '');
}
const toPrice = p => typeof p === 'number' ? p : Number(String(p || '').replace(/[^0-9.]/g, ''));

function normaliseOffers(raw, cfg) {
  const allowed = src => !cfg.allowed.length || cfg.allowed.some(a => String(src || '').toLowerCase().includes(a));
  return raw.filter(r => r.title && allowed(r.source)).map(r => ({
    pid: r.pid ? String(r.pid) : '', title: r.title, store: storeName(r.source), price: toPrice(r.price), link: r.link || '',
    image: r.image || '', rating: Number(r.rating) || 0, reviews: r.reviews || 0, delivery: r.delivery ? String(r.delivery).slice(0, 60) : '', tk: tokens(r.title),
    thumbs: (r.thumbs || []).filter(u => typeof u === 'string' && u.startsWith('http')).slice(0, 4),
    snippet: r.snippet ? String(r.snippet).slice(0, 400) : '', ext: (r.ext || []).map(e => String(e).slice(0, 50)).slice(0, 6),
    token: r.token ? String(r.token).slice(0, 2000) : ''
  })).filter(o => o.price > 0);
}

export function buildProducts(raw, cfg) {
  const groups = [];
  for (const o of normaliseOffers(raw, cfg)) {
    const g = groups.find(g => g.items.some(it => (o.pid && it.pid === o.pid) || similar(it.tk, o.tk)));
    if (g) g.items.push(o); else groups.push({ items: [o] });
  }
  return groups.map(g => {
    const byStore = new Map();
    for (const o of g.items) if (!byStore.has(o.store) || o.price < byStore.get(o.store).price) byStore.set(o.store, o);
    const list = [...byStore.values()].sort((a, b) => a.price - b.price);
    return {
      id: 'p' + Math.abs([...norm(g.items[0].title)].reduce((h, c) => (h * 33 + c.charCodeAt(0)) | 0, 7)).toString(36),
      title: g.items[0].title, image: list.find(o => o.image)?.image || '',
      images: [...new Set(g.items.flatMap(o => [o.image, ...(o.thumbs || [])]).filter(Boolean))].slice(0, 6),
      description: g.items.map(o => o.snippet).find(Boolean) || '',
      highlights: [...new Set(g.items.flatMap(o => o.ext || []))].slice(0, 6),
      token: (list.find(o => o.token) || g.items.find(o => o.token) || {}).token || '',
      rating: Math.max(...g.items.map(o => o.rating)), reviews: Math.max(...g.items.map(o => Number(o.reviews) || 0)),
      offers: list.map(o => ({ store: o.store, price: o.price, link: o.link, delivery: o.delivery, fast: isFast(o.delivery) }))
    };
  }).sort((a, b) => b.offers.length - a.offers.length || a.offers[0].price - b.offers[0].price).slice(0, 12);
}

// Search again using one product's title and keep only listings that are the same product.
export function matchingOffers(title, raw, cfg) {
  const tk = tokens(title);
  const list = normaliseOffers(raw, cfg).filter(o => similar(tk, o.tk));
  const byStore = new Map();
  for (const o of list) if (!byStore.has(o.store) || o.price < byStore.get(o.store).price) byStore.set(o.store, o);
  const offers = [...byStore.values()].sort((a, b) => a.price - b.price);
  return { image: offers.find(o => o.image)?.image || '', offers: offers.map(o => ({ store: o.store, price: o.price, link: o.link, delivery: o.delivery, fast: isFast(o.delivery) })) };
}

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

// ---------- full product record (description, photos, more stores, options) ----------
const asList = v => Array.isArray(v) ? v : [];
const text = v => (typeof v === 'string' ? v : '').trim();

export async function fetchProductDetails(token, cfg) {
  const url = new URL('https://serpapi.com/search.json');
  url.search = new URLSearchParams({ engine: 'google_immersive_product', page_token: token, more_stores: '1', api_key: cfg.key }).toString();
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('Details provider returned ' + r.status);
  return normaliseDetails(await r.json(), cfg);
}

// The provider's field names can vary by product, so every field is read defensively.
export function normaliseDetails(j, cfg) {
  const pr = j.product_results || j;
  const about = pr.about_the_product || j.about_the_product || {};
  const description = text(about.description) || text(pr.description) || text(j.description);
  const features = [...asList(about.features), ...asList(pr.features)].map(f => typeof f === 'string' ? f : text(f && (f.text || f.title))).filter(Boolean).slice(0, 10);
  const images = [...asList(pr.thumbnails), ...asList(pr.images)].map(i => typeof i === 'string' ? i : (i && i.link) || '').filter(u => /^https?:/.test(u)).slice(0, 8);
  const specs = {};
  for (const sp of [...asList(pr.specifications), ...asList(j.specifications)]) {
    const k = text(sp && (sp.title || sp.name)), v = text(sp && (sp.value || sp.text));
    if (k && v) specs[k] = v;
  }
  const variants = [...asList(pr.variants), ...asList(j.variants)].map(v => ({
    name: text(v && v.title) || 'Option',
    values: asList(v && v.items).map(i => text(i && (i.name || i.title))).filter(Boolean).slice(0, 12)
  })).filter(v => v.values.length > 1).slice(0, 3);
  const allowed = src => !cfg.allowed.length || cfg.allowed.some(a => String(src || '').toLowerCase().includes(a));
  const stores = [...asList(pr.stores), ...asList(j.stores)].filter(s => s && allowed(s.name || s.source)).map(s => ({
    store: storeName(s.name || s.source), price: toPrice(s.extracted_price ?? s.price), link: s.link || '',
    delivery: String(s.delivery || s.shipping || '').slice(0, 60)
  })).filter(s => s.price > 0).map(s => ({ ...s, fast: isFast(s.delivery) })).slice(0, 14);
  return { description, features, images, specs, variants, stores };
}

export function mockDetails(title) {
  const words = String(title).split(/\s+/).slice(0, 3).join(' ');
  return {
    description: `${title}. This is sample product text shown because no search key is set. With a real key this area shows the product description from the shopping listing.`,
    features: ['Sample feature one', 'Sample feature two', 'Sample feature three'],
    images: [svgThumb(words, '#1d4ed8'), svgThumb(words + ' 2', '#7a2e8e'), svgThumb(words + ' 3', '#0A7A2F')],
    specs: { Brand: 'Sample', Material: 'Sample' }, variants: [], stores: []
  };
}
