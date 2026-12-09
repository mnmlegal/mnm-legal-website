# Shop: Beyond the Black Coat (Razorpay + Cloudflare Worker)

## How it works
- **Website (this repo, public, Vercel):** `shop.html` and `shop.js` hold the form and Razorpay Checkout. There are **no secrets and no PDF** here.
- **Checkout service (private repo `mnmlegal/mnm-book-shop-worker`, Cloudflare Workers Free):**
  - creates a Razorpay order for a fixed **₹250**, or **₹150** with coupon **MNM100** (coupons live in `COUPONS` in the Worker's `src/index.js`);
  - verifies the payment with Razorpay;
  - lets the buyer choose **Hindi or English**; the order records the language and the link serves only that edition;
  - issues a **one-time** download link valid for **7 days**.
- **The PDF** lives only in that private repo, as a Worker Static Asset. Without a valid link, direct requests are blocked.
- **Link limits:** each payment allows **one** download (a retry within 2 minutes is allowed for a broken download). The download is recorded in the free Cloudflare D1 database `mnm-book-shop-downloads` (payment ID + time only). Once used, neither the link nor "Already paid?" gives the PDF again.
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
