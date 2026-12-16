# GRO Commerce on Cloudflare + GitHub

Static storefront in `public/`, backend as Cloudflare Cloudflare Workers code (handlers in `functions/api/`, wired up in `src/worker.js`).

```
public/index.html        the storefront
functions/api/search.js  GET  /api/search?q=...   live search, grouping, caching
functions/api/orders.js  POST /api/orders         saves an order   (GET lists them, needs ADMIN_TOKEN)
functions/api/health.js  GET  /api/health
lib/search.js            shared search logic
```

With no key set, search returns clearly labelled **sample results**, so you can deploy and try
everything first.

## 1. Put it on GitHub
Create a repository and upload this whole folder. The top level must show `functions`, `lib`,
`public`, `src`, `package.json` and `wrangler.toml`. Never commit your API key.

## 2. Connect it to Cloudflare (Workers with static assets)
1. Cloudflare dashboard, Workers & Pages, Create, import a repository, pick yours.
2. Leave the build command empty. Keep the deploy command `npx wrangler deploy`.
3. Open `wrangler.toml` and make `name` match the project name shown in Cloudflare exactly.
4. Deploy. The first deploy also creates the `DB` database (D1) automatically, and the tables
   (users, sessions, orders) are created the first time anyone uses the site.

## 3. Add secrets (project, Settings, Variables and Secrets)
- `SERPAPI_KEY` (secret) switches from sample results to live results.
- `ADMIN_TOKEN` (secret) lets you list all orders.
- Optional: `ALLOWED_STORES`, `COUNTRY`, `TEST_MODE`.
Redeploy after changing them.

## Accounts and login
Everything in Gro needs an account. The login screen shows first; search, compare and orders are
refused by the server unless the visitor is logged in, so nobody can use your search credits
without signing up.

- **Sign up** needs a name, email and a password (at least 8 characters, a letter and a number, not a
  commonly used password). **Log in** needs the email and password.
- **Passwords** are never stored. Each one is scrambled with PBKDF2-SHA256 (100,000 rounds, the maximum
  Cloudflare Workers allows) and a random salt.
- **Sessions** use a random 256-bit token in an HttpOnly, Secure, SameSite cookie for 30 days. Only a
  hash of the token is stored, so a leaked database cannot be used to log in.
- **Safety:** 5 wrong passwords per email and IP locks logins for 15 minutes; sign-ups, searches and
  orders are rate limited per user or IP; all writes need the same-site header and JSON, which blocks
  cross-site forgery; wrong email and wrong password show the same message.
- **Account page:** order history, change password (logs out other devices), log out, delete account.
- If hashing hits Cloudflare's free-plan CPU limit (errors on sign-up or login), switch the Worker to
  the Paid plan; do not lower the number of rounds.

Not included yet (needs an email service such as Resend or Cloudflare Email): email verification and
"forgot password". Anyone can currently sign up with any email address.

## See your orders
```
curl -H "Authorization: Bearer YOUR_ADMIN_TOKEN" https://YOUR-SITE.workers.dev/api/orders
```
Or use the D1 database page in the Cloudflare dashboard.

## Pages and flow
- **Home:** hero, five feature items, Shop by Category, Today's Top Deals and the Become a GRO Seller banner.
- **Product > Compare Prices page:** opening a deal or a search result shows the stores side by side (Price Comparison and Price History tabs, wishlist, price alert). Each store has **Select** and **Go to Store**.
- **Select > Product page:** the chosen store's price with photos, size and colour, quantity, **Add to Cart** and **Buy Now**, and delivery details. **Buy Now** goes straight to the delivery form.
- **Deals page:** all deals, Direct Buy on GRO (GRO Noise Pro), and trending searches.
- **Sell on GRO page:** how it works, the application form and the dashboard preview.
- Browser Back and Forward work between these pages.
- **Login and sign up:** visitors can look around first. The header has **Log in** and **Sign up** buttons. Searching, browsing categories, applying to sell and placing an order ask the visitor to log in. On phones a welcome screen offers Get Started / Sign In.
- **GRO Collection** is switched off for now. Its files are saved in `later/` outside the live site (see `later/README.txt`).
- Deals, store prices and features are in `public/featured.json`. They are samples until you replace them (`"sample": true`).

## The GRO Commerce design
The site follows the supplied design: royal blue and gold, the gold-leaf logo, the Playfair Display headline font
with Inter text, and the home page sections (hero, features, categories, today's deals, price comparison, direct
buy, seller dashboard, become a seller, trust bar). On phones it becomes the app layout with a bottom tab bar.

- **`public/featured.json`** controls the home page deals, the Price Comparison panel and the Direct Buy panel.
  While `"sample": true`, the page shows a "Sample deals" note and the numbers are only examples. Put your real
  deals in the file and set `"sample": false` to hide the note.
- **Seller Dashboard** on the home page is a visual preview (marked "Preview"). Real seller tools are not built
  yet. **Start Selling** opens a real application form; applications are saved and you can read them with
  `curl -H "Authorization: Bearer YOUR_ADMIN_TOKEN" https://YOUR-SITE/api/sellers`.
- **Price History, Price Alerts, My Addresses, Payment Methods, Business accounts and global shipping (USD)** show
  "coming soon" because they are not built yet. **Refer & Earn** shows a code but credits are not tracked yet.
- Artwork (logo, hero, category icons) is in `public/art/` as SVG and can be replaced.
- Brand files are in `public/brand/`; the full kit is in `gro-logo-kit.zip`.

## 3D effects
- **Hero:** the globe, podium, laptop, headphones and bag are separate layers. They float, follow the mouse with
  different depths, and the globe slowly turns. The layers are `public/art/hero-*.svg`.
- **Cards:** deals and category tiles tilt toward the pointer with a light sheen, and their pictures pop forward on hover.
  Tilt stops while the pointer is on a button so buttons never move under the cursor.
- **Scroll:** sections tilt up into place as they appear.
- Visitors who turn on "reduce motion" in their device settings get none of the animation. Phones and tablets
  (no hover) skip the tilt and keep the gentle floating.

## Earning commission (affiliate links)
Every price row has a **Buy** button. It opens `/api/go`, which logs the click and sends the shopper to the
store with your affiliate ID added on the server. Set these in Cloudflare (Settings, Variables and Secrets), then redeploy:

| Name | What it is |
|---|---|
| `AMAZON_TAG` | your Amazon Associates tracking ID, for example `grosol-21` |
| `FLIPKART_AFFID` | your Flipkart affiliate ID |
| `AFFILIATE_TEMPLATE` | optional wrapper for all other stores (EarnKaro, Cuelinks, vCommission), with `{url}` where the store address goes, for example `https://linksredirect.com/?cid=YOUR_ID&source=linkkit&url={url}` |

- See clicks per store (last 30 days): `curl -H "Authorization: Bearer YOUR_ADMIN_TOKEN" https://YOUR-SITE/api/clicks`
- Links go to each store's **search page** for the product (with your ID), unless the search provider returns a
  direct product address on the store's own website, which is then used. Store search addresses are in
  `lib/affiliate.js`; check each once and fix any that changed.
- **Amazon rules to read before you rely on this:** the Associates Operating Agreement limits how Amazon prices and
  ratings may be shown (it expects them to come from Amazon's own Product Advertising API or Creators API, not
  from other sources) and requires the standard disclosure, a live approved account (3 qualifying sales within
  180 days for new accounts) and no self-purchases. Prices on Gro come from a shopping-search provider, so for Amazon
  items consider showing "Check price on Amazon" and using Amazon's API for price data. Breaking the rules can
  close your Associates account and cancel unpaid commission.
- Commission is earned only on purchases made through the **Buy** button. Orders placed with **Add to Gro cart**
  are bought by Gro, which Amazon does not pay commission on.

## Product descriptions and photos
Search results from the shopping provider carry only a title, price, store, a few small photos and a one-line
snippet. When a shopper opens a product page, Gro asks the provider for the full record (`/api/details`):
description, feature list, specifications, more photos, extra stores, and options such as sizes where the
provider lists them. This costs **one extra search credit per product opened**, then the answer is kept for a
day. Each user can open about 40 products per 10 minutes. The provider's field names can differ between
products, so every field is read defensively; if a product has no description in Google's data, the page says
so and points to the store. For richer Amazon-only data (title, features, all photos, variations) use Amazon's own
product API once your Associates account is approved.

## Product pages, sizes and colours
Tapping a product photo or name opens its page: photo gallery (hover to zoom), size and colour choices, every
store's price with **Buy** and **Add to Gro cart**. Sizes and colours are required before adding to the cart and
are saved on the order. For Gro Collection items set them in `public/gro-collection.json` under `options`
(each option has a `name` and `values`; a colour value can have a `hex` and an `image`, which swaps the photo).
For other stores' products, sizes shown are typical guesses from the product name; the store's own page is the
source of truth, which is why **Buy** is the main button.

## 3D hero
The home page hero is a Three.js scene (a chrome cart with gifts, a gift box, a Gro shopping bag, rupee coins and
sparkles) lit with studio reflections, with an intro drop-in, scroll parallax and click or drag interaction. If WebGL is
not available a glossy CSS 3D price-card version is shown instead. Add `?debug3d` to the address to see the error
message if the 3D scene does not appear.

## Legal pages, footer and brand
- `public/terms.html`, `privacy.html` and `delete-account.html` are drafts for **Gro Sol Private Limited**.
  Every yellow `[bracket]` (CIN, address, grievance officer, emails, courts) must be filled in, a lawyer
  should review the text, and the yellow "Draft" box at the top of each page must be deleted before launch.
  The footer on the site and the login screen link to them. Google Play needs the privacy and delete pages.
- Logo files are in `public/brand/` (SVG and PNG). The full kit with app icons is in the separate
  `gro-logo-kit.zip`.
- `lib/assetlinks.js` holds the Android app-link fingerprint (see the Play Store guide).
- `public/sw.js` and `offline.html` make Gro work as an installable app; `/api/` is never cached.

## Install as an app
The site has a web app manifest and icons, so on a phone you can use "Add to Home Screen" and Gro opens
like an app. A store app (Play Store or App Store) would need a separate wrapper project.

## Look, 3D hero and interactions
- Look: white page, pink buttons, neon lime and yellow accents (top strip, selected chips, savings badges), and the lowest price keeps its glowing green border. Fonts are Inter for text and Assistant for headings, close to the type used by Nykaa and Myntra (Myntra's own font, Whitney, is paid and not included). To change
  the main colour, edit the line starting `:root[data-palette="blue"]` in `public/index.html`
  (the name is historical) and the `--accent` value near the end of the style block.
- The home page hero is a real 3D scene (a shopping cart, gift box, bag and rupee coins) drawn with
  Three.js r128, loaded from cdnjs. Drag to turn it; tap an object to open that category. If the
  script cannot load or the device has no WebGL, a simple CSS cube is shown instead.
- Other interactions: product cards tilt toward the pointer, items fly into the cart when added,
  a heart saves items (shown under Saved), recent searches appear on the home page, sections fade
  in as you scroll, and a back-to-top button appears. Reduced-motion visitors get none of the animation.

## 24-hour delivery categories
The 24-hour delivery page lists 32 categories drawn from Zepto, Blinkit, Swiggy Instamart and BigBasket
(fruits and vegetables, dairy, atta and dals, munchies, cleaning, pet care, electricals, puja, and more).
Tapping a tile searches that category; under the tiles there are direct links to search it on each
quick-delivery store. The list lives in the `QUICK` array in `public/index.html`: add, rename or remove
tiles there. Stores such as Zepto and Blinkit do not publish product feeds, so full catalogues and
live quick-delivery prices need a partnership or official API from each store. Alcohol and tobacco
categories are deliberately left out.

## Medicines, 24-hour delivery and gifts
- **Medicines:** results from pharmacies (Tata 1mg, PharmEasy, Apollo Pharmacy, Netmeds) show a
  "Buy at <pharmacy>" button that opens the pharmacy's own page. Gro does not sell, stock or deliver
  medicines, and a notice says so. Selling medicines yourself needs a drug licence, and prescription
  medicines need a valid prescription, so talk to a lawyer or pharmacist before changing this.
- **24-hour delivery:** stores such as Blinkit, Zepto, Swiggy Instamart, BigBasket and JioMart also
  use "Buy at <store>", because they deliver within hours themselves. In live results, the delivery
  text each store gives is shown, and the "Within 24 hours" filter keeps products with a fast offer.
- To make Gro itself deliver within 24 hours, you need your own stock and riders. Items in
  `public/gro-collection.json` are the right place for that; ask for a "delivers in 24 hours" label.
- **Gifts:** compared across Amazon, Flipkart, Ferns N Petals and IGP, with Add to cart.

## Testing as a live user first
The site starts in **test mode**: a banner says orders are not fulfilled and no payment is taken, and
every saved order is marked `test: true`. When you are ready for real customers, add the variable
`TEST_MODE` with the value `false` (and add payments first).

Suggested order:
1. Deploy with no `SERPAPI_KEY` and click through everything on your phone and computer.
2. Add `SERPAPI_KEY`, redeploy, and search 10 to 15 real products. Check the images, prices and stores.
3. Share the link with 3 to 5 friends and ask them to search, add to cart and place a test order.
4. Look at the saved orders  and note anything that confused them.

## Protect the search
Each search can cost money with your search provider. Add a Cloudflare rate-limiting rule
(Security, WAF, Rate limiting rules) for the path `/api/search`, for example 30 requests per
minute per IP. Results are already cached for 10 minutes.

## See your orders
```
curl -H "Authorization: Bearer YOUR_ADMIN_TOKEN" https://YOUR-SITE.pages.dev/api/orders
```
Or open the D1 database in the Cloudflare dashboard.

## Run it on your computer
```
npm install
cp .dev.vars.example .dev.vars
npm run dev
```
Then open the address Wrangler prints. Orders are stored in a local simulation.

## Before real customers
- Add a payment gateway (Razorpay or Cashfree). No money is collected today.
- Re-check the live price with the store before buying; the order API trusts the browser's price.
- Back up your D1 database regularly (Cloudflare has a built-in export), and add a privacy policy and terms page, because you now store names and emails.
- You will need GST registration, a returns policy and support as the seller.
- Check your search provider's current field names, pricing and terms before launch.
