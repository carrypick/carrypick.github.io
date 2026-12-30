// Fetch Amazon's approved image URLs at runtime. The Worker keeps each URL for under 24 hours;
// this page keeps it only in memory and restores its local illustration when the URL expires.
(function () {
  var endpoint = window.CARRYPICK_AMAZON_IMAGE_API;
  var images = Array.prototype.slice.call(document.querySelectorAll("img[data-amazon-image]"));
  if (!endpoint || !images.length) return;

  var asins = Array.from(new Set(images.map(function (img) { return img.getAttribute("data-amazon-image"); })));
  var url;
  try {
    url = new URL(endpoint);
    if (url.protocol !== "https:") return;
  } catch (err) { return; }
  url.searchParams.set("asins", asins.join(","));

  fetch(url.toString(), { credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" })
    .then(function (response) { if (!response.ok) throw new Error("Image service unavailable"); return response.json(); })
    .then(function (data) {
      images.forEach(function (img) {
        var item = data.images && data.images[img.getAttribute("data-amazon-image")];
        if (!item || !/^https:\/\/m\.media-amazon\.com\//.test(item.url || "") || !item.expiresAt) return;
        var remaining = item.expiresAt * 1000 - Date.now();
        if (remaining <= 0 || remaining > 24 * 60 * 60 * 1000) return;

        img.dataset.fallbackSrc = img.getAttribute("src");
        img.dataset.fallbackAlt = img.getAttribute("alt") || "";
        img.dataset.expiresAt = String(item.expiresAt);
        img.onload = function () {
          img.alt = img.getAttribute("data-image-alt") || img.dataset.fallbackAlt;
          var figure = img.closest("figure");
          if (figure) {
            figure.classList.add("amazon-image-active");
            var caption = figure.querySelector("figcaption");
            if (caption) {
              caption.dataset.fallbackText = caption.textContent;
              caption.textContent = "Product photo from Amazon.in. Click the image to view this listing.";
            }
          }
        };
        img.onerror = function () { restore(img); };
        img.src = item.url;
        window.setTimeout(function () { restore(img); }, remaining);
      });
    })
    .catch(function () { /* Local illustrations remain visible when the API is unavailable. */ });

  function restore(img) {
    if (!img.dataset.fallbackSrc) return;
    img.onload = null;
    img.onerror = null;
    img.src = img.dataset.fallbackSrc;
    img.alt = img.dataset.fallbackAlt || "";
    delete img.dataset.fallbackSrc;
    delete img.dataset.expiresAt;
    var figure = img.closest("figure");
    if (figure) {
      figure.classList.remove("amazon-image-active");
      var caption = figure.querySelector("figcaption");
      if (caption && caption.dataset.fallbackText) {
        caption.textContent = caption.dataset.fallbackText;
        delete caption.dataset.fallbackText;
      }
    }
  }
})();
