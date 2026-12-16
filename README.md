# Gro on Cloudflare Pages + GitHub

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
4. Deploy. The first deploy also creates the `ORDERS` storage automatically.

## 3. Add secrets (project, Settings, Variables and Secrets)
- `SERPAPI_KEY` (secret) switches from sample results to live results.
- `ADMIN_TOKEN` (secret) lets you list orders.
- Optional: `ALLOWED_STORES`, `COUNTRY`, `TEST_MODE`.
Redeploy after changing them. Secrets are kept across deploys; everything else (bindings) lives in
`wrangler.toml`, which is the source of truth.

## Your own Gro Collection (house brand)
Items from your own store live in `public/gro-collection.json`, and their photos in `public/gro/`.
They appear on the home page, on the Gro Collection page, and at the top of matching searches, with
a Details section (description and specifications) and their own price.

To add or change an item:
1. Upload square photos (about 1000 x 1000, `.jpg` or `.webp`) into `public/gro/`.
2. Open `public/gro-collection.json` and copy one item. Change `id` (must be unique), `name`,
   `category`, `sub`, `price`, `mrp` (the crossed-out price), `images` (for example
   `["/gro/ring-1.jpg", "/gro/ring-2.jpg"]`), `tags` (extra words people may search), `description`
   and `details` (any labels you like, such as Material, Weight, Care).
3. Delete the line `"sample": true` so the "Sample item" label disappears.
4. Commit to GitHub; Cloudflare redeploys by itself.

The six items provided are placeholders with sample artwork. Replace them with your real products.

## Look, 3D hero and interactions
- Colours are coral and peach on white (the top strip is a peach-to-yellow gradient); the lowest price keeps its glowing green border. To change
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
4. Look at the saved orders (see below) and note anything that confused them.

## 4. Protect the search
Each search can cost money with your search provider. Add a Cloudflare rate-limiting rule
(Security, WAF, Rate limiting rules) for the path `/api/search`, for example 30 requests per
minute per IP. Results are already cached for 10 minutes.

## See your orders
```
curl -H "Authorization: Bearer YOUR_ADMIN_TOKEN" https://YOUR-SITE.pages.dev/api/orders
```
Or open the KV namespace in the dashboard.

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
- Move orders to a proper database (Cloudflare D1) as volume grows; KV is fine to start.
- You will need GST registration, a returns policy and support as the seller.
- Check your search provider's current field names, pricing and terms before launch.
