// Show live fields returned by Amazon's Creators API. Product data is cached
// by the Worker for one hour; unavailable fields are simply omitted.
(function () {
  var endpoint = window.CARRYPICK_AMAZON_PRODUCT_API;
  var cards = Array.prototype.slice.call(document.querySelectorAll("[data-amazon-product-details]"));
  if (!endpoint || !cards.length) return;

  var uniqueAsins = Array.from(new Set(cards.map(function (card) { return card.dataset.asin; }).filter(Boolean)));
  var batches = [];
  for (var i = 0; i < uniqueAsins.length; i += 10) batches.push(uniqueAsins.slice(i, i + 10));
  batches.reduce(function (pending, batch) {
    return pending.then(function () { return loadBatch(batch); });
  }, Promise.resolve());

  function loadBatch(asins) {
    var url;
    try {
      url = new URL(endpoint);
      if (url.protocol !== "https:") return Promise.resolve();
    } catch (_) { return Promise.resolve(); }
    url.searchParams.set("asins", asins.join(","));
    return fetch(url.toString(), { credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" })
      .then(function (response) { if (!response.ok) throw new Error("Amazon details unavailable"); return response.json(); })
      .then(function (data) {
        cards.forEach(function (card) {
          var asin = card.dataset.asin;
          if (asins.indexOf(asin) === -1) return;
          var product = data.products && data.products[asin];
          if (product) render(card, product);
        });
      })
      .catch(function () { /* Keep the existing product copy and Amazon link as a fallback. */ });
  }

  function render(card, product) {
    var item = product.itemInfo || {};
    var listing = product.offersV2 && product.offersV2.listings && product.offersV2.listings[0] || {};
    var price = listing.price || {};
    var current = price.money && price.money.displayAmount;
    var mrp = price.savingBasis && price.savingBasis.money && price.savingBasis.money.displayAmount;
    var savings = price.savings || {};
    var availability = listing.availability && listing.availability.message;
    var deal = listing.dealDetails && listing.dealDetails.badge;
    var brand = item.byLineInfo && item.byLineInfo.brand && item.byLineInfo.brand.displayValue;
    var full = card.dataset.amazonProductDetails === "full";
    var fragment = document.createDocumentFragment();

    if (deal) fragment.appendChild(badge(deal, "amazon-live-deal"));
    var priceRow = document.createElement("div");
    priceRow.className = "amazon-live-price-row";
    if (current) {
      var currentEl = document.createElement("strong");
      currentEl.className = "amazon-live-price";
      currentEl.textContent = current;
      priceRow.appendChild(currentEl);
    }
    if (mrp && mrp !== current) {
      var mrpEl = document.createElement("del");
      mrpEl.className = "amazon-live-mrp";
      mrpEl.textContent = mrp;
      priceRow.appendChild(mrpEl);
    }
    if (Number.isFinite(Number(savings.percentage)) && Number(savings.percentage) > 0) {
      priceRow.appendChild(badge(Number(savings.percentage) + "% off", "amazon-live-saving"));
    }
    if (priceRow.childNodes.length) fragment.appendChild(priceRow);

    var facts = [];
    if (availability) facts.push(["Availability", availability]);
    if (listing.condition && listing.condition.value) facts.push(["Condition", listing.condition.value]);
    if (listing.merchantInfo && listing.merchantInfo.name) facts.push(["Sold by", listing.merchantInfo.name]);
    if (brand) facts.push(["Brand", brand]);
    facts.forEach(function (fact) {
      var row = document.createElement("p");
      row.className = "amazon-live-fact";
      var label = document.createElement("span");
      label.className = "amazon-live-label";
      label.textContent = fact[0] + ": ";
      row.appendChild(label);
      row.appendChild(document.createTextNode(fact[1]));
      fragment.appendChild(row);
    });

    if (full) {
      var amazonTitle = item.title && item.title.displayValue;
      if (amazonTitle) {
        var title = document.createElement("p");
        title.className = "amazon-live-title";
        title.textContent = "Amazon listing: " + amazonTitle;
        fragment.appendChild(title);
      }
      var features = item.features && item.features.displayValues || [];
      if (features.length) {
        var featureList = document.createElement("ul");
        featureList.className = "amazon-live-features";
        features.slice(0, 6).forEach(function (feature) {
          var li = document.createElement("li");
          li.textContent = feature;
          featureList.appendChild(li);
        });
        fragment.appendChild(featureList);
      }

      var specs = productSpecs(item.productInfo);
      if (specs.length) {
        var specList = document.createElement("dl");
        specList.className = "amazon-live-specs";
        specs.slice(0, 8).forEach(function (spec) {
          var dt = document.createElement("dt"); dt.textContent = spec[0];
          var dd = document.createElement("dd"); dd.textContent = spec[1];
          specList.appendChild(dt); specList.appendChild(dd);
        });
        fragment.appendChild(specList);
      }
    }

    var checkedAt = Number(product.fetchedAt) * 1000;
    if (checkedAt) {
      var updated = document.createElement("p");
      updated.className = "amazon-live-updated";
      updated.textContent = "Amazon data checked " + new Date(checkedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
      fragment.appendChild(updated);
    }
    if (fragment.childNodes.length) {
      card.replaceChildren(fragment);
      card.classList.add("amazon-live-loaded");
    }
  }

  function productSpecs(productInfo) {
    if (!productInfo) return [];
    var rows = [];
    Object.keys(productInfo).forEach(function (key) {
      var field = productInfo[key];
      if (!field || typeof field !== "object" || !field.displayValue) return;
      rows.push([humanize(field.label || key), field.displayValue]);
    });
    var dimensions = productInfo.itemDimensions;
    if (dimensions && typeof dimensions === "object") {
      var parts = [];
      ["length", "width", "height"].forEach(function (key) {
        var dimension = dimensions[key];
        if (dimension && dimension.displayValue) parts.push(formatNumber(dimension.displayValue) + " " + (dimension.unit || ""));
      });
      if (parts.length) rows.push(["Dimensions", parts.join(" × ")]);
      if (dimensions.weight && dimensions.weight.displayValue) rows.push(["Weight", formatNumber(dimensions.weight.displayValue) + " " + (dimensions.weight.unit || "")]);
    }
    return rows;
  }

  function badge(text, className) {
    var el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    return el;
  }

  function formatNumber(value) {
    var number = Number(value);
    return Number.isFinite(number) ? String(Math.round(number * 10) / 10) : String(value);
  }

  function humanize(value) {
    return String(value).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
  }
})();
