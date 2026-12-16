# Gro on Cloudflare Pages + GitHub

Static storefront in `public/`, backend as Cloudflare Pages Functions in `functions/`.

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
Create a new repository and upload this whole folder (or `git init`, `git add .`, `git commit`,
`git push`). The `.gitignore` already keeps secrets out. Never commit your API key.

## 2. Connect it to Cloudflare Pages
1. Cloudflare dashboard, then **Workers & Pages**, then **Create**, then **Pages**, then **Connect to Git**.
2. Choose your repository.
3. Framework preset: **None**. Build command: leave empty. Build output directory: `public`.
4. **Save and Deploy**. The `functions` folder at the root is picked up automatically.

Cloudflare renames menu items from time to time. If a label differs, look for the same idea in the
Pages project's Settings.

## 3. Add settings (Pages project, Settings)
- **Variables and Secrets**, Production: add `SERPAPI_KEY` (secret) to switch from sample results to
  live results. Optional: `ADMIN_TOKEN` (secret) to list orders, `ALLOWED_STORES`, `COUNTRY`.
- **Storage**: create a **KV namespace** (e.g. `gro-orders`). Then in the Pages project's
  **Bindings** (Functions), add a **KV namespace binding** with variable name `ORDERS`.
- Redeploy after adding bindings or secrets.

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
Then open the address Wrangler prints. Orders are stored in a local KV simulation.

## Before real customers
- Add a payment gateway (Razorpay or Cashfree). No money is collected today.
- Re-check the live price with the store before buying; the order API trusts the browser's price.
- Move orders to a proper database (Cloudflare D1) as volume grows; KV is fine to start.
- You will need GST registration, a returns policy and support as the seller.
- Check your search provider's current field names, pricing and terms before launch.
