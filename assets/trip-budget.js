// Trip budget calculator + split the bill (tools/trip-budget-calculator.html).
// Every amount is typed in by the reader; we never fill in prices. Inputs are kept in localStorage
// and can travel in the link (#plan=...), so friends open the same plan.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var form = $("tb"), sp = $("sp");
  if (!form || !sp) return;
  var KEY = "cp-trip-budget";
  var F = ["people", "nights", "travel", "hotel", "rooms", "food", "local", "activities", "visa", "shopping", "buffer"];
  var PARTS = [["travel", "Travel"], ["stay", "Hotel"], ["food", "Food"], ["local", "Local transport"], ["activities", "Activities"],
    ["visa", "Visa or permits"], ["shopping", "Shopping"], ["buffer", "Buffer"]];
  var friends = [], exps = [];
  var CUR = { INR: ["₹", "en-IN", 0], USD: ["$", "en-US", 0], EUR: ["€", "en-IE", 0], GBP: ["£", "en-GB", 0], AED: ["AED ", "en-AE", 0],
    SGD: ["S$", "en-SG", 0], THB: ["฿", "en-US", 0], JPY: ["¥", "ja-JP", 0], AUD: ["A$", "en-AU", 0] };
  var cur = "INR"; // only the symbol and number format change: no conversion, no rates
  var validCurrency = function (c) { return typeof c === "string" && Object.prototype.hasOwnProperty.call(CUR, c); };
  var precision = function () { return cur === "JPY" ? 0 : 2; };
  var scale = function () { return Math.pow(10, precision()); };
  var minor = function (n) { return Math.round((n + Number.EPSILON) * scale()); };
  var money = function (n) { var c = CUR[cur]; return c[0] + n.toLocaleString(c[1], { maximumFractionDigits: precision() }); };
  var validAmount = function (n) { return typeof n === "number" && isFinite(n) && n > 0 && n <= 100000000000; };
  var validIndex = function (i) { return Number.isInteger(i) && i >= 0 && i < friends.length; };
  var everyone = function () { return friends.map(function (_, i) { return i; }); };
  var referenced = function (i) { return exps.some(function (x) { return x.by === i || x.for.indexOf(i) !== -1; }); };
  var notice = function (msg) { var status = $("sp-status"); if (status) status.textContent = msg; };
  var num = function (id) { var v = parseFloat($("tb-" + id).value); return isFinite(v) && v > 0 ? v : 0; };
  var esc = function (s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; };

  function state() {
    var f = {};
    F.forEach(function (k) { var v = $("tb-" + k).value; if (v !== "") f[k] = v; });
    return { f: f, p: friends, e: exps, c: cur };
  }
  function load(s) {
    if (!s || typeof s !== "object") return;
    var f = s.f || {};
    if (validCurrency(s.c)) { cur = s.c; $("tb-cur").value = cur; }
    F.forEach(function (k) { $("tb-" + k).value = f[k] != null ? String(f[k]).slice(0, 12) : ""; });
    friends = Array.isArray(s.p) ? s.p.filter(function (x) { return typeof x === "string"; }).slice(0, 30).map(function (x) { return x.slice(0, 30); }) : [];
    exps = [];
    if (Array.isArray(s.e)) s.e.slice(0, 200).forEach(function (x) {
      if (!x || !validIndex(x.by) || !validAmount(x.amt)) return;
      // An older plan used [] to mean everyone in the saved roster. Freeze that
      // roster on first load; a roster from before that save cannot be recovered.
      var legacy = !Array.isArray(x.for) || !x.for.length;
      var forList = legacy ? everyone() : x.for.filter(function (i, pos, all) {
        return validIndex(i) && all.indexOf(i) === pos;
      });
      if (!forList.length || (!legacy && forList.length !== x.for.length)) return;
      exps.push({ by: x.by, what: String(x.what || "").slice(0, 40), amt: x.amt, for: forList, legacy: legacy || x.legacy === true });
    });
  }
  function link() {
    return location.href.split("#")[0] + "#plan=" + encodeURIComponent(JSON.stringify(state()));
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state())); localStorage.setItem(KEY + "-cur", cur); } catch (err) {}
    $("tb-wa").href = "https://wa.me/?text=" + encodeURIComponent("Our trip budget on CarryPick: " + link());
  }

  function calc() {
    var people = Math.round(num("people")), nights = Math.round(num("nights"));
    var days = nights + 1, rooms = num("rooms") || (people ? 1 : 0);
    var v = {
      travel: num("travel") * people, stay: num("hotel") * rooms * nights, food: num("food") * people * days,
      local: num("local") * days, activities: num("activities"), visa: num("visa") * people, shopping: num("shopping")
    };
    var sub = 0; for (var k in v) sub += v[k];
    v.buffer = sub * Math.min(num("buffer"), 100) / 100;
    var total = sub + v.buffer;
    var out = $("tb-out"), bar = $("tb-bar"), leg = $("tb-legend");
    if (!total) {
      out.textContent = "Type in your people, nights and amounts to see your total.";
      bar.hidden = true; leg.innerHTML = ""; return;
    }
    var bits = ["Total: " + money(total)];
    if (people) bits.push(money(total / people) + " per person");
    if (nights) bits.push(money(total / days) + " per day (" + days + " days)");
    out.textContent = bits.join(" · ");
    bar.innerHTML = ""; leg.innerHTML = "";
    PARTS.forEach(function (p, i) {
      var amt = v[p[0]]; if (!amt) return;
      var pct = amt / total * 100;
      var s = document.createElement("span");
      s.className = "tc-seg tc-c" + i; s.style.width = pct + "%"; s.title = p[1];
      bar.appendChild(s);
      var li = document.createElement("li");
      li.innerHTML = '<i class="tc-dot tc-c' + i + '"></i>' + esc(p[1]) + ": <strong>" + money(amt) + "</strong> (" + Math.round(pct) + "%)";
      leg.appendChild(li);
    });
    bar.hidden = false;
  }

  // ---------- split the bill ----------
  function renderSplit() {
    var fl = $("sp-friends"), payer = $("sp-payer"), forBox = $("sp-for");
    fl.innerHTML = ""; payer.innerHTML = ""; forBox.innerHTML = "";
    friends.forEach(function (n, i) {
      var li = document.createElement("li");
      li.textContent = n + " ";
      var rm = document.createElement("button");
      rm.type = "button"; rm.textContent = "×"; rm.setAttribute("data-rm", i);
      rm.setAttribute("aria-label", "Remove " + n);
      if (referenced(i)) { rm.disabled = true; rm.title = "Remove this friend's payments first"; }
      li.appendChild(rm); fl.appendChild(li);
      var o = document.createElement("option"); o.value = i; o.textContent = n; payer.appendChild(o);
      var l = document.createElement("label"); l.className = "pm-pill";
      l.innerHTML = '<input type="checkbox" value="' + i + '" checked> ' + esc(n);
      forBox.appendChild(l);
    });
    $("sp-for-box").hidden = friends.length < 2;
    var legacyNotice = $("sp-legacy");
    if (legacyNotice) legacyNotice.hidden = !exps.some(function (x) { return x.legacy; });
    var el = $("sp-exp"); el.innerHTML = "";
    exps.forEach(function (x, i) {
      var li = document.createElement("li");
      var who = " (split between " + x.for.map(function (j) { return friends[j]; }).join(", ") + ")";
      li.innerHTML = "<span>" + esc(friends[x.by]) + " paid <strong>" + money(x.amt) + "</strong>" + (x.what ? " for " + esc(x.what) : "") + esc(who) +
        '</span> <button type="button" aria-label="Remove payment" data-rx="' + i + '">×</button>';
      el.appendChild(li);
    });
    settle();
  }
  function settle() {
    var out = $("sp-out");
    if (friends.length < 2 || !exps.length) {
      out.innerHTML = friends.length < 2 ? '<p class="hint">Add at least two friends to split the bill.</p>' : '<p class="hint">Add a payment to see who owes whom.</p>';
      return;
    }
    var bal = friends.map(function () { return 0; }), spent = 0;
    exps.forEach(function (x) {
      // Split integer minor units and distribute any remainder deterministically
      // in the saved participant order. The balances add to exactly zero.
      var units = minor(x.amt), share = Math.floor(units / x.for.length), remainder = units % x.for.length;
      bal[x.by] += units; spent += units;
      x.for.forEach(function (j, k) { bal[j] -= share + (k < remainder ? 1 : 0); });
    });
    var cred = [], debt = [];
    bal.forEach(function (b, i) { if (b > 0) cred.push([i, b]); else if (b < 0) debt.push([i, -b]); });
    cred.sort(function (a, b) { return b[1] - a[1]; }); debt.sort(function (a, b) { return b[1] - a[1]; });
    var moves = [], c = 0, d = 0;
    while (c < cred.length && d < debt.length) {
      var amt = Math.min(cred[c][1], debt[d][1]);
      moves.push(esc(friends[debt[d][0]]) + " pays " + esc(friends[cred[c][0]]) + " <strong>" + money(amt / scale()) + "</strong>");
      cred[c][1] -= amt; debt[d][1] -= amt;
      if (!cred[c][1]) c++;
      if (!debt[d][1]) d++;
    }
    var html = "<p><strong>Spent together: " + money(spent / scale()) + "</strong></p>";
    html += moves.length ? "<h3>Settle up</h3><ul class=\"tc-settle\"><li>" + moves.join("</li><li>") + "</li></ul>" : "<p>Everyone is square. Nobody owes anything.</p>";
    out.innerHTML = html;
  }

  // ---------- events ----------
  F.forEach(function (k) { $("tb-" + k).addEventListener("input", function () { calc(); save(); }); });
  function addFriend() {
    var n = $("sp-name").value.trim().slice(0, 30);
    if (!n || friends.length >= 30) return;
    notice(""); friends.push(n); $("sp-name").value = ""; $("sp-name").focus();
    renderSplit(); save();
  }
  $("sp-add-f").addEventListener("click", addFriend);
  $("sp-name").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); addFriend(); } });
  $("sp-add-e").addEventListener("click", function () {
    var amt = parseFloat($("sp-amt").value), by = parseInt($("sp-payer").value, 10);
    if (!validAmount(amt) || !minor(amt) || !validIndex(by)) { notice("Enter a valid payment amount and choose who paid."); $("sp-amt").focus(); return; }
    if (exps.length >= 200) { notice("This plan already has 200 payments."); return; }
    var forList = [];
    Array.prototype.forEach.call($("sp-for").querySelectorAll("input"), function (c) { if (c.checked) forList.push(+c.value); });
    if (!forList.length) { notice("Choose at least one person to split this payment between."); return; }
    notice("");
    exps.push({ by: by, what: $("sp-what").value.trim().slice(0, 40), amt: amt, for: forList, legacy: false });
    $("sp-amt").value = ""; $("sp-what").value = "";
    renderSplit(); save();
  });
  sp.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t.hasAttribute("data-rm")) {
      var i = +t.getAttribute("data-rm");
      if (!validIndex(i) || referenced(i)) { notice("Remove this friend's payments before removing the friend."); return; }
      notice(""); friends.splice(i, 1);
      exps = exps.map(function (x) {
        x.by = x.by > i ? x.by - 1 : x.by;
        x.for = x.for.map(function (j) { return j > i ? j - 1 : j; });
        return x;
      });
      renderSplit(); save();
    } else if (t.hasAttribute("data-rx")) {
      var ix = +t.getAttribute("data-rx");
      if (!Number.isInteger(ix) || ix < 0 || ix >= exps.length) return;
      notice(""); exps.splice(ix, 1); renderSplit(); save();
    }
  });
  $("tb-copy").addEventListener("click", function () {
    var url = link(), btn = this;
    try { history.replaceState(null, "", url); } catch (err) {}
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { btn.textContent = "Link copied"; }, function () {});
  });
  $("tb-reset").addEventListener("click", function () {
    notice(""); load({ f: {}, p: [], e: [], c: cur });
    try { localStorage.removeItem(KEY); history.replaceState(null, "", location.pathname); } catch (err) {}
    calc(); renderSplit(); save();
  });

  // ---------- start: the link wins over what this browser saved ----------
  var start = null, m = location.hash.match(/^#plan=(.+)$/);
  if (m) { try { start = JSON.parse(decodeURIComponent(m[1])); } catch (err) {} }
  if (!start) { try { start = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (err) {} }
  if (!start) { try { var sc = localStorage.getItem(KEY + "-cur"); if (validCurrency(sc)) start = { c: sc }; } catch (err) {} }
  load(start);
  $("tb-print").hidden = true;
  $("tb-cur").addEventListener("change", function () { cur = validCurrency(this.value) ? this.value : "INR"; calc(); renderSplit(); save(); });
  form.hidden = false; sp.hidden = false;
  calc(); renderSplit(); save();
})();
