// Builds the link a shopper is sent to when they tap "Buy" on a third-party store, adding your
// affiliate IDs on the server (so they can be changed without touching the website code).
//
// Settings (Cloudflare > your project > Settings > Variables and Secrets):
//   AMAZON_TAG          your Amazon Associates tracking ID, e.g. grosol-21
//   FLIPKART_AFFID      your Flipkart affiliate ID
//   AFFILIATE_TEMPLATE  optional link-wrapper for every other store (EarnKaro, Cuelinks, vCommission...).
//                       Use {url} where the store address goes, e.g.
//                       https://linksredirect.com/?cid=YOUR_ID&source=linkkit&url={url}

const enc = encodeURIComponent;
const slug = q => String(q).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// store name -> [domain, search-page builder]
export const STORES = {
  'Amazon': ['amazon.in', q => `https://www.amazon.in/s?k=${enc(q)}`],
  'Amazon Fresh': ['amazon.in', q => `https://www.amazon.in/s?k=${enc(q)}&i=nowstore`],
  'Amazon Now': ['amazon.in', q => `https://www.amazon.in/s?k=${enc(q)}`],
  'Flipkart': ['flipkart.com', q => `https://www.flipkart.com/search?q=${enc(q)}`],
  'Flipkart Minutes': ['flipkart.com', q => `https://www.flipkart.com/search?q=${enc(q)}`],
  'Myntra': ['myntra.com', q => `https://www.myntra.com/${slug(q)}`],
  'Ajio': ['ajio.com', q => `https://www.ajio.com/search/?text=${enc(q)}`],
  'Nykaa': ['nykaa.com', q => `https://www.nykaa.com/search/result/?q=${enc(q)}`],
  'Croma': ['croma.com', q => `https://www.croma.com/searchB?q=${enc(q)}`],
  'Tata CLiQ': ['tatacliq.com', q => `https://www.tatacliq.com/search/?searchCategory=all&text=${enc(q)}`],
  'Tira': ['tirabeauty.com', q => `https://www.tirabeauty.com/products?q=${enc(q)}`],
  'Reliance Digital': ['reliancedigital.in', q => `https://www.reliancedigital.in/search?q=${enc(q)}`],
  'BigBasket': ['bigbasket.com', q => `https://www.bigbasket.com/ps/?q=${enc(q)}`],
  'JioMart': ['jiomart.com', q => `https://www.jiomart.com/search/${enc(q)}`],
  'DMart Ready': ['dmart.in', q => `https://www.dmart.in/search?searchTerm=${enc(q)}`],
  'Blinkit': ['blinkit.com', q => `https://blinkit.com/s/?q=${enc(q)}`],
  'Zepto': ['zeptonow.com', q => `https://www.zeptonow.com/search?query=${enc(q)}`],
  'Swiggy Instamart': ['swiggy.com', q => `https://www.swiggy.com/instamart/search?query=${enc(q)}`],
  'Decathlon': ['decathlon.in', q => `https://www.decathlon.in/search?query=${enc(q)}`],
  'FirstCry': ['firstcry.com', q => `https://www.firstcry.com/search?q=${enc(q)}`],
  'Hamleys': ['hamleys.in', q => `https://www.hamleys.in/search?q=${enc(q)}`],
  'Crossword': ['crossword.in', q => `https://www.crossword.in/search?q=${enc(q)}`],
  'Bookswagon': ['bookswagon.com', q => `https://www.bookswagon.com/search-books/${enc(q)}`],
  'HealthKart': ['healthkart.com', q => `https://www.healthkart.com/search?q=${enc(q)}`],
  'Tata 1mg': ['1mg.com', q => `https://www.1mg.com/search/all?name=${enc(q)}`],
  'PharmEasy': ['pharmeasy.in', q => `https://pharmeasy.in/search/all?name=${enc(q)}`],
  'Apollo Pharmacy': ['apollopharmacy.in', q => `https://www.apollopharmacy.in/search-medicines/${enc(q)}`],
  'Netmeds': ['netmeds.com', q => `https://www.netmeds.com/catalogsearch/result/?q=${enc(q)}`],
  'Ferns N Petals': ['fnp.com', q => `https://www.fnp.com/search?q=${enc(q)}`],
  'IGP': ['igp.com', q => `https://www.igp.com/search?q=${enc(q)}`],
  'CaratLane': ['caratlane.com', q => `https://www.caratlane.com/search?q=${enc(q)}`],
  'BlueStone': ['bluestone.com', q => `https://www.bluestone.com/search?q=${enc(q)}`],
  'Tanishq': ['tanishq.co.in', q => `https://www.tanishq.co.in/search?q=${enc(q)}`],
  'GIVA': ['giva.co', q => `https://www.giva.co/search?q=${enc(q)}`],
  'Voylla': ['voylla.com', q => `https://www.voylla.com/search?q=${enc(q)}`],
  'Melorra': ['melorra.com', q => `https://www.melorra.com/search?q=${enc(q)}`],
  'Palmonas': ['palmonas.com', q => `https://www.palmonas.com/search?q=${enc(q)}`],
  'Country Delight': ['countrydelight.in', q => `https://www.countrydelight.in/search?q=${enc(q)}`],
  'Licious': ['licious.in', q => `https://www.licious.in/search?q=${enc(q)}`]
};

const hostOk = (url, domain) => { try { const h = new URL(url).hostname; return h === domain || h.endsWith('.' + domain); } catch { return false; } };

// Returns the final address, or null if the store is not one we know.
export function buildStoreUrl(env, store, query, direct) {
  const entry = STORES[store];
  if (!entry) return null;
  const [domain, search] = entry;
  let url = direct && /^https?:\/\//i.test(direct) && hostOk(direct, domain) ? direct : search(String(query || '').slice(0, 150));
  const u = new URL(url);
  if (domain === 'amazon.in' && env.AMAZON_TAG) u.searchParams.set('tag', env.AMAZON_TAG);
  if (domain === 'flipkart.com' && env.FLIPKART_AFFID) u.searchParams.set('affid', env.FLIPKART_AFFID);
  url = u.toString();
  const tpl = env.AFFILIATE_TEMPLATE;
  if (tpl && tpl.includes('{url}') && domain !== 'amazon.in' && domain !== 'flipkart.com') url = tpl.replace('{url}', encodeURIComponent(url));
  return url;
}
export const knownStores = () => Object.keys(STORES);
