const API_URL = "https://creatorsapi.amazon/catalog/v1/getItems";
const TOKEN_URL = "https://api.amazon.co.uk/auth/o2/token"; // Creators API v3.2 credentials (EU region; includes India)
const MARKETPLACE = "www.amazon.in";
const SITE_ORIGIN = "https://carrypick.github.io";
const IMAGE_URL_TTL = 23 * 60 * 60;
const PRODUCT_DATA_TTL = 60 * 60;

let accessToken = "";
let tokenExpiresAt = 0;
let allowedAsins = null;
let allowlistExpiresAt = 0;
let nextApiRequestAt = 0;

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    const isImageRequest = pathname === "/v1/images";
    const isProductRequest = pathname === "/v1/products";
    if (!isImageRequest && !isProductRequest) return new Response("Not found", { status: 404 });
    const origin = request.headers.get("Origin") || "";
    const cors = origin === SITE_ORIGIN ? {
      "Access-Control-Allow-Origin": SITE_ORIGIN,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    } : {};

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, cors);
    if (origin && origin !== SITE_ORIGIN) return json({ error: "Origin not allowed" }, 403);
    if (!env.AMAZON_CLIENT_ID || !env.AMAZON_CLIENT_SECRET || !env.AMAZON_PARTNER_TAG || !env.IMAGE_CACHE) {
      return json({ error: "Image service is not configured" }, 503, cors);
    }

    const requested = new URL(request.url).searchParams.get("asins");
    const asins = Array.from(new Set((requested || "").split(",").map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean)));
    const maxAsins = isImageRequest ? 60 : 10;
    if (!asins.length || asins.length > maxAsins || asins.some(function (asin) { return !/^[A-Z0-9]{10}$/.test(asin); })) {
      return json({ error: "Provide 1 to " + maxAsins + " valid ASINs" }, 400, cors);
    }

    try {
      const allowlist = await getAllowlist();
      if (asins.some(function (asin) { return !allowlist.has(asin); })) return json({ error: "Unknown product" }, 404, cors);

      const results = {};
      const missing = [];
      for (const asin of asins) {
        const cacheKey = (isImageRequest ? "image:" : "product:") + asin;
        const cached = await env.IMAGE_CACHE.get(cacheKey, "json");
        if (cached && cached.expiresAt > Math.floor(Date.now() / 1000)) results[asin] = cached;
        else missing.push(asin);
      }

      for (let i = 0; i < missing.length; i += 10) {
        const batch = missing.slice(i, i + 10);
        if (i) await wait(1050);
        await waitForApiSlot();
        const token = await getAccessToken(env);
        const resources = isImageRequest ? ["images.primary.large"] : [
          "itemInfo.title",
          "itemInfo.byLineInfo",
          "itemInfo.features",
          "itemInfo.productInfo",
          "itemInfo.technicalInfo",
          "offersV2.listings.availability",
          "offersV2.listings.condition",
          "offersV2.listings.dealDetails",
          "offersV2.listings.isBuyBoxWinner",
          "offersV2.listings.merchantInfo",
          "offersV2.listings.price",
          "offersV2.listings.type"
        ];
        const response = await fetch(API_URL, {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json",
            "x-marketplace": MARKETPLACE
          },
          body: JSON.stringify({
            itemIds: batch,
            itemIdType: "ASIN",
            marketplace: MARKETPLACE,
            partnerTag: env.AMAZON_PARTNER_TAG,
            ...(isProductRequest ? { condition: "New" } : {}),
            resources: resources
          })
        });
        if (!response.ok) return json({ error: "Amazon image lookup failed", status: response.status }, 502, cors);
        const payload = await response.json();
        const items = (payload.itemsResult && payload.itemsResult.items) || [];
        for (const item of items) {
          const now = Math.floor(Date.now() / 1000);
          let entry;
          let ttl;
          if (isImageRequest) {
            const image = item.images && item.images.primary && item.images.primary.large;
            if (!image || !image.url || !image.url.startsWith("https://m.media-amazon.com/")) continue;
            ttl = IMAGE_URL_TTL;
            entry = {
              url: image.url,
              width: Number(image.width) || 500,
              height: Number(image.height) || 500,
              expiresAt: now + ttl
            };
          } else {
            ttl = PRODUCT_DATA_TTL;
            entry = {
              itemInfo: item.itemInfo || null,
              offersV2: item.offersV2 || null,
              fetchedAt: now,
              expiresAt: now + ttl
            };
          }
          await env.IMAGE_CACHE.put((isImageRequest ? "image:" : "product:") + item.asin,
            JSON.stringify(entry), { expirationTtl: ttl });
          results[item.asin] = entry;
        }
      }
      return json(isImageRequest ? { images: results } : { products: results }, 200, cors);
    } catch (_) {
      return json({ error: "Image service temporarily unavailable" }, 503, cors);
    }
  }
};

async function getAccessToken(env) {
  if (accessToken && tokenExpiresAt > Date.now() + 60000) return accessToken;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: env.AMAZON_CLIENT_ID,
      client_secret: env.AMAZON_CLIENT_SECRET,
      scope: "creatorsapi::default"
    })
  });
  if (!response.ok) throw new Error("Amazon authentication failed");
  const data = await response.json();
  accessToken = data.access_token;
  tokenExpiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
  return accessToken;
}

async function getAllowlist() {
  if (allowedAsins && allowlistExpiresAt > Date.now()) return allowedAsins;
  const response = await fetch(SITE_ORIGIN + "/amazon-asins.json", { cache: "no-store" });
  if (!response.ok) throw new Error("Product list unavailable");
  allowedAsins = new Set(await response.json());
  allowlistExpiresAt = Date.now() + 60 * 60 * 1000;
  return allowedAsins;
}

async function waitForApiSlot() {
  const delay = Math.max(0, nextApiRequestAt - Date.now());
  if (delay) await wait(delay);
  nextApiRequestAt = Date.now() + 1050;
}

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, headers || {})
  });
}
