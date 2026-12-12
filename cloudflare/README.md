# Amazon product images

The storefront stays static. Product photo URLs come from Amazon.in's Creators API through this Worker, which keeps only those URLs in Cloudflare KV for 23 hours. The browser requests the Worker without credentials and falls back to CarryPick's drawing if a photo is missing or expires. Never download Amazon product images or commit API image URLs.

## One-time setup

1. In Amazon Associates Central for the `carrypick-21` India store, open **Tools → Creators API** and create API credentials. Amazon's current India documentation requires 10 qualifying sales in the last 30 days; the Associates dashboard showed 10 shipped items for Nov 10–Dec 9, 2026. Amazon may still need to confirm the account is API-enabled.
2. Install Wrangler from Cloudflare's official package and sign in to the Cloudflare account that will host this Worker.
3. From this directory, create a KV namespace with `npx wrangler kv namespace create IMAGE_CACHE`; replace the placeholder `id` in `wrangler.toml` with the ID Wrangler returns.
4. Add the API secrets without putting them in this repository:

   ```sh
   npx wrangler secret put AMAZON_CLIENT_ID
   npx wrangler secret put AMAZON_CLIENT_SECRET
   npx wrangler secret put AMAZON_PARTNER_TAG
   ```

   Enter the Associates client ID, client secret, and `carrypick-21` partner tag at the prompts.
5. Deploy from this directory with `npx wrangler deploy`. The Worker URL will look like `https://carrypick-amazon-images.<account-subdomain>.workers.dev`.
6. Set `amazon_images_api` in `data/config.json` to that URL plus `/v1/images`, run `sh scripts/publish.sh "Use current Amazon product images"`, and push the site. `build.py` publishes `amazon-asins.json` so the Worker only serves images for CarryPick's listed products.

The Worker requests only primary large images, keeps each returned image URL in KV for 23 hours, and the page drops it from the DOM when that period ends. Keep the Cloudflare KV binding and the storefront allowlist URL intact. If API access or an image is unavailable, product illustrations continue to work.
