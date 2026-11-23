/* VIN lookup page: free NHTSA decode + recalls, and disabled history-report placeholders. No API keys. */
(function (global) {
  "use strict";

  const RECALLS_API = "https://api.nhtsa.gov/recalls/recallsByVehicle";
  const RECALLS_VIN_PAGE = "https://www.nhtsa.gov/recalls?vin=";
  const PARTNERS_FILE = "data/vin-partners.json";
  const SAMPLE_VIN = "1HGCM82633A004352";

  const FIELDS = [
    ["ModelYear", "Year"],
    ["Make", "Make"],
    ["Model", "Model"],
    ["_trim", "Trim"],
    ["BodyClass", "Body"],
    ["_engine", "Engine"],
    ["DriveType", "Drive"],
    ["FuelTypePrimary", "Fuel"],
    ["PlantCountry", "Plant country"]
  ];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => (global.SiteApp && SiteApp.escapeHtml)
    ? SiteApp.escapeHtml(s)
    : String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let last = null;
  let partners = [];

  function trimText(row) {
    return [row.Trim, row.Series, row.Trim2, row.Series2].map((v) => String(v || "").trim()).find(Boolean) || "";
  }

  function engineText(row) {
    const parts = [];
    const disp = parseFloat(row.DisplacementL);
    if (!isNaN(disp) && disp > 0) parts.push((Math.round(disp * 10) / 10).toFixed(1) + " L");
    if (row.EngineCylinders) parts.push(row.EngineCylinders + "-cylinder");
    if (row.EngineModel) parts.push(row.EngineModel);
    if (row.EngineHP) parts.push(row.EngineHP + " hp");
    return parts.join(", ");
  }

  function displayRow(row) {
    return Object.assign({}, row, { _trim: trimText(row), _engine: engineText(row) });
  }

  function setStatus(msg, kind) {
    const el = $("vin-status");
    el.textContent = msg;
    el.classList.toggle("is-error", kind === "error");
  }

  function setInputError(errors) {
    const input = $("vin");
    const box = $("vin-error");
    if (errors && errors.length) {
      input.setAttribute("aria-invalid", "true");
      box.hidden = false;
      box.textContent = errors.join(" ");
    } else {
      input.removeAttribute("aria-invalid");
      box.hidden = true;
      box.textContent = "";
    }
  }

  function recallsUrl(vin) {
    return RECALLS_VIN_PAGE + encodeURIComponent(vin);
  }

  function officialRecallsLink(vin, label) {
    return `<a href="${esc(recallsUrl(vin))}" target="_blank" rel="noopener">` +
      esc(label || "Check this VIN on NHTSA's recall page") + " ↗</a>";
  }

  function showRecallsFallback(vin, reason) {
    const box = $("vin-recalls-body");
    box.innerHTML = `<p>${esc(reason)}</p><p>${officialRecallsLink(vin)}</p>`;
  }

  async function loadRecalls(vin, row) {
    const section = $("vin-recalls");
    const box = $("vin-recalls-body");
    section.hidden = false;
    const make = (row.Make || "").trim();
    const model = (row.Model || "").trim();
    const year = (row.ModelYear || "").trim();
    if (!make || !model || !year) {
      showRecallsFallback(vin, "This decode did not include a make, model and year, so a model-year recall search could not be run.");
      return;
    }
    const api = `${RECALLS_API}?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${encodeURIComponent(year)}`;
    box.innerHTML = `<p>Checking NHTSA recalls for ${esc(year)} ${esc(make)} ${esc(model)}…</p>`;
    try {
      const res = await fetch(api);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const list = data.results || data.Results || [];
      const count = typeof data.Count === "number" ? data.Count : list.length;
      if (!count || !list.length) {
        box.innerHTML = `<p>NHTSA has no recalls on file for the ${esc(year)} ${esc(make)} ${esc(model)}. That does not mean the vehicle is free of defects.</p><p>${officialRecallsLink(vin, "Double-check this VIN on NHTSA's recall page")}</p>`;
        return;
      }
      const renderList = (showAll) => {
        const limit = 8;
        const visible = showAll || list.length <= limit ? list : list.slice(0, limit);
        const items = visible.map((r) => {
          const id = r.NHTSACampaignNumber || "";
          const when = r.ReportReceivedDate || "";
          const component = r.Component || "Recall";
          const summary = String(r.Summary || "").trim();
          const short = summary.length > 280 ? summary.slice(0, 280).trim() + "…" : summary;
          const flags = [
            r.parkIt ? "Park the vehicle until it is repaired" : "",
            r.parkOutSide ? "Park the vehicle outdoors until it is repaired" : ""
          ].filter(Boolean);
          return `<li class="vin-recall">
            <div class="vin-recall-head">
              <strong>${esc(component)}</strong>
              ${id ? `<span class="tag">${esc(id)}</span>` : ""}
              ${when ? `<span class="vin-recall-date">${esc(when)}</span>` : ""}
            </div>
            ${flags.map((f) => `<p class="vin-recall-flag">${esc(f)}</p>`).join("")}
            ${short ? `<p>${esc(short)}</p>` : ""}
          </li>`;
        }).join("");
        const more = (!showAll && list.length > limit)
          ? `<button class="btn btn-ghost btn-sm" type="button" id="vin-recalls-more">Show all ${count} recalls</button>`
          : "";
        box.innerHTML = `<p>${count} recall${count === 1 ? "" : "s"} on file for the ${esc(year)} ${esc(make)} ${esc(model)}, from NHTSA's public recall data. This is a model-year search, not a guarantee for this exact vehicle.</p>
          <ul class="vin-recall-list">${items}</ul>
          ${more}
          <p>${officialRecallsLink(vin, "See this VIN on NHTSA's recall page")}</p>`;
        const moreBtn = $("vin-recalls-more");
        if (moreBtn) moreBtn.addEventListener("click", () => renderList(true));
      };
      renderList(false);
    } catch (err) {
      showRecallsFallback(
        vin,
        "The recall list could not be loaded in this browser (" + (err && err.message ? err.message : "request failed") + "). You can still check the official NHTSA page."
      );
    }
  }

  function partnerHref(partner, vin) {
    const template = String(partner.urlTemplate || "").trim();
    if (!template) return "";
    if (!/^https?:\/\//i.test(template)) return "";
    return template.split("{VIN}").join(encodeURIComponent(vin));
  }

  function renderPartners(vin) {
    const actions = $("vin-partner-actions");
    const disclosure = $("vin-affiliate-disclosure");
    const disclaimer = $("vin-nmvtis-disclaimer");
    const note = $("vin-partner-note");
    const enabled = partners.filter((p) => p && p.enabled && partnerHref(p, vin || "TESTVINTESTVIN001"));
    if (!partners.length || !enabled.length) {
      actions.innerHTML = `<p class="vin-soon">No paid report links are active yet. This section is a placeholder until a provider is chosen and turned on in the site config.</p>`;
      disclosure.hidden = true;
      disclaimer.hidden = true;
      note.hidden = false;
      return;
    }
    note.hidden = true;
    disclosure.hidden = false;
    disclaimer.hidden = false;
    actions.innerHTML = enabled.map((p) => {
      const href = partnerHref(p, vin);
      const label = p.buttonLabel || "Full vehicle history report";
      const name = p.name ? ` (${p.name})` : "";
      if (!vin || !href) {
        return `<button class="btn btn-ghost" type="button" disabled>${esc(label)}${esc(name)}</button>`;
      }
      return `<a class="btn btn-primary" href="${esc(href)}" target="_blank" rel="noopener nofollow sponsored">${esc(label)}${esc(name)} ↗</a>`;
    }).join("");
  }

  async function loadPartners() {
    try {
      const res = await fetch(SiteApp.url(PARTNERS_FILE), { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      partners = Array.isArray(data.partners) ? data.partners : [];
    } catch (err) {
      partners = [];
    }
    renderPartners(last && last.vin);
  }

  function showDecode(data) {
    last = data;
    const row = displayRow(data.row || {});
    const grid = $("vin-grid");
    grid.innerHTML = FIELDS.map(([key, label]) => {
      const value = row[key] && String(row[key]).trim() ? String(row[key]).trim() : "—";
      return `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
    }).join("");
    const nhtsaStatus = (data.row && data.row.ErrorText) ? String(data.row.ErrorText) : "";
    $("vin-nhtsa-status").textContent = nhtsaStatus ? ("NHTSA: " + nhtsaStatus) : "";
    $("vin-result").classList.add("open");
    $("search-from-vin").disabled = !(row.Make && row.Model);
    renderPartners(data.vin);
    const path = location.pathname + "?vin=" + encodeURIComponent(data.vin);
    if (location.search !== "?vin=" + encodeURIComponent(data.vin)) {
      history.replaceState(null, "", path);
    }
  }

  async function lookup(vinRaw) {
    const input = $("vin");
    const checked = SiteVPIC.validateVin(vinRaw);
    input.value = checked.vin || SiteVPIC.normalizeVin(vinRaw);
    if (!checked.ok) {
      setInputError(checked.errors);
      setStatus("Please correct the VIN and try again.", "error");
      $("vin-result").classList.remove("open");
      $("vin-recalls").hidden = true;
      last = null;
      renderPartners("");
      return;
    }
    setInputError(null);
    setStatus("Decoding with NHTSA vPIC…");
    $("vin-result").classList.remove("open");
    $("vin-recalls").hidden = true;
    try {
      const data = await SiteVPIC.decodeVin(checked.vin);
      showDecode(data);
      setStatus("Decoded with free NHTSA vPIC data.");
      await loadRecalls(data.vin, data.row || {});
    } catch (err) {
      setStatus(err.message || "Decode failed.", "error");
    }
  }

  function init() {
    SiteApp.renderChrome("vin");
    SiteApp.injectSeo({
      title: "VIN lookup — " + SiteApp.cfg.siteName,
      description: "Look up a 17-character VIN with free NHTSA vehicle specs and recall data. Paid history-report links are not active yet.",
      path: "vin.html",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: "Car Compass VIN lookup",
        url: SiteApp.cfg.baseUrl + "vin.html",
        applicationCategory: "AutomotiveApplication",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        description: "Free VIN decode and recall check using public NHTSA data."
      }
    });

    const form = $("vin-form");
    const input = $("vin");

    input.addEventListener("input", () => {
      const next = SiteVPIC.normalizeVin(input.value).slice(0, 17);
      if (input.value !== next) input.value = next;
      if ($("vin-error").hidden === false && SiteVPIC.validateVin(input.value).ok) setInputError(null);
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      lookup(input.value);
    });

    $("sample-vin").addEventListener("click", () => {
      input.value = SAMPLE_VIN;
      lookup(SAMPLE_VIN);
    });

    $("search-from-vin").addEventListener("click", () => {
      if (!last || !last.row) return;
      SiteApp.goSearch({
        make: last.row.Make || "",
        model: last.row.Model || "",
        yearFrom: last.row.ModelYear || "",
        yearTo: last.row.ModelYear || "",
        country: "worldwide"
      });
    });

    loadPartners();

    const preset = new URLSearchParams(location.search).get("vin");
    if (preset) {
      input.value = SiteVPIC.normalizeVin(preset);
      lookup(preset);
    }
  }

  global.VinLookup = { init, lookup };
})(window);
