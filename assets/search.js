// Search CarryPick's static page index. Search results are a navigation aid and are not indexed pages.
(function () {
  var form = document.querySelector(".site-search-form");
  var input = document.getElementById("site-search-query");
  var status = document.getElementById("site-search-status");
  var list = document.getElementById("site-search-results");
  if (!form || !input || !status || !list) return;

  var indexPromise;
  var searchTimer;
  var defaultStatus = "Search guides, baggage rules, product picks and tools.";

  function clean(value) {
    return String(value || "").toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim();
  }
  function addResult(row) {
    var item = document.createElement("li");
    var heading = document.createElement("h2");
    var link = document.createElement("a");
    var summary = document.createElement("p");
    link.textContent = row.title;
    link.href = "./" + row.path.split("/").map(encodeURIComponent).join("/");
    heading.appendChild(link);
    summary.textContent = row.description || row.text.slice(0, 220);
    item.appendChild(heading);
    item.appendChild(summary);
    list.appendChild(item);
  }
  function getIndex() {
    if (!indexPromise) {
      indexPromise = fetch("search-index.json", { credentials: "same-origin" }).then(function (response) {
        if (!response.ok) throw new Error("Search index unavailable");
        return response.json();
      });
    }
    return indexPromise;
  }
  function search() {
    var rawQuery = input.value.trim().slice(0, 120);
    if (input.value.length > 120) input.value = rawQuery;
    var query = clean(rawQuery);
    list.textContent = "";
    if (query.length < 2) {
      status.textContent = query ? "Enter at least two characters to search." : defaultStatus;
      return;
    }

    status.textContent = "Searching CarryPick…";
    getIndex().then(function (rows) {
      var terms = query.split(/\s+/).filter(Boolean);
      var hits = rows.map(function (row) {
        var title = clean(row.title), description = clean(row.description), body = clean(row.text);
        var score = 0;
        for (var i = 0; i < terms.length; i++) {
          var term = terms[i];
          if (title.indexOf(term) === 0) score += 9;
          else if (title.indexOf(term) !== -1) score += 7;
          else if (description.indexOf(term) !== -1) score += 3;
          else if (body.indexOf(term) !== -1) score += 1;
          else return null;
        }
        return { row: row, score: score };
      }).filter(Boolean).sort(function (a, b) { return b.score - a.score || a.row.title.localeCompare(b.row.title); });
      hits.slice(0, 20).forEach(function (hit) { addResult(hit.row); });
      status.textContent = hits.length ? "Showing " + Math.min(hits.length, 20) + " of " + hits.length + " results for “" + rawQuery + "”." : "No matches yet. Try a broader term, like “bag”, “India” or an airline name.";
    }).catch(function () {
      status.textContent = "Search is temporarily unavailable. Browse the guides, baggage rules or tools from the menu.";
    });
  }

  input.value = new URLSearchParams(window.location.search).get("q") || "";
  input.addEventListener("input", function () {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(search, 120);
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    search();
    var url = new URL(window.location.href);
    if (input.value.trim()) url.searchParams.set("q", input.value.trim());
    else url.searchParams.delete("q");
    window.history.replaceState({}, "", url);
  });
  search();
})();
