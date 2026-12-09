# Shop: Beyond the Black Coat (Razorpay + Cloudflare Worker)

## How it works
- **Website (this repo, public, Vercel):** `shop.html` and `shop.js` hold the form and Razorpay Checkout. There are **no secrets and no PDF** here.
- **Checkout service (private repo `mnmlegal/mnm-book-shop-worker`, Cloudflare Workers Free):**
  - creates a Razorpay order for a fixed **₹250**;
  - verifies the payment with Razorpay;
  - issues a download link valid for **7 days**.
- **The PDF** lives only in that private repo, as a Worker Static Asset. Without a valid link, direct requests are blocked.
- **Link limits:** a link has no download counter. Anyone who has it can use it until it expires.
- **Costs:** Razorpay's normal per-transaction fees apply. Cloudflare and Vercel stay on their free plans.

## Turning the shop on
1. Deploy the Worker (see the private repo's README) and set its three secrets. Start with Razorpay **Test Mode** keys.
2. In `shop.js`, set
   ```js
   const SHOP_API = "https://mnm-book-shop.<your-subdomain>.workers.dev";
   ```
   Then commit and push. Vercel deploys the site automatically.
3. While `SHOP_API` is empty, the page shows "Coming Soon".
4. Test with Razorpay test payment methods. Then switch the Worker secrets to **Live** keys. No website change is needed.

## Dormant code
`functions/` and `firebase.json` (codebase "shop") are an earlier Firebase version. They are **not deployed or used**.
