// Address suggestions while typing, from OpenStreetMap data via the public Photon service (photon.komoot.io).
// No key needed. The text typed into the address fields is sent to that service; manual entry always works.

const ENDPOINT = "https://photon.komoot.io/api/";
const MIN_CHARS = 4;
const DEBOUNCE_MS = 350;

/** "Straße Nr., PLZ Ort" from a Photon feature, or null if it has no street (e.g. a shop or a bare city). */
export function formatAddress(properties) {
  const p = properties || {};
  if (p.countrycode && p.countrycode !== "DE") return null;
  const street = p.street || (p.osm_key === "highway" ? p.name : "");
  if (!street) return null;
  const place = p.city || p.town || p.village || p.locality || p.district || "";
  const town = [p.postcode, place].filter(Boolean).join(" ");
  const line = p.housenumber ? `${street} ${p.housenumber}` : street;
  return town ? `${line}, ${town}` : line;
}

async function fetchSuggestions(query, signal) {
  const url = `${ENDPOINT}?${new URLSearchParams({ q: query, lang: "de", limit: "8" })}`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Photon ${response.status}`);
  const { features = [] } = await response.json();
  return [...new Set(features.map(f => formatAddress(f.properties)).filter(Boolean))].slice(0, 5);
}

function attach(input) {
  const list = document.createElement("ul");
  list.className = "suggestions";
  list.id = `${input.id}-suggestions`;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  input.parentElement.append(list);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-autocomplete", "list");

  let timer, controller, active = -1, latest = "";

  const close = () => {
    list.hidden = true; active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };
  const highlight = index => {
    const items = [...list.children];
    active = items.length ? (index + items.length) % items.length : -1;
    items.forEach((li, i) => li.classList.toggle("active", i === active));
    if (active >= 0) input.setAttribute("aria-activedescendant", items[active].id);
  };
  const choose = text => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));   // same handling as typing: status, autosave
    close();
  };
  const show = suggestions => {
    if (!suggestions.length) { close(); return; }
    list.innerHTML = "";
    suggestions.forEach((text, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.textContent = text;
      // mousedown instead of click: it fires before the input loses focus
      li.addEventListener("mousedown", event => { event.preventDefault(); choose(text); });
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    active = -1;
  };

  input.addEventListener("input", event => {
    if (event.isTrusted === false) return;   // our own dispatch after choosing
    clearTimeout(timer);
    controller?.abort();
    const query = input.value.trim();
    latest = query;
    if (query.length < MIN_CHARS) { close(); return; }
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const suggestions = await fetchSuggestions(query, controller.signal);
        if (query === latest && document.activeElement === input) show(suggestions);
      } catch { /* offline, blocked or rate-limited: just no suggestions */ }
    }, DEBOUNCE_MS);
  });
  input.addEventListener("keydown", event => {
    if (list.hidden) return;
    if (event.key === "ArrowDown") { event.preventDefault(); highlight(active + 1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); highlight(active - 1); }
    else if (event.key === "Enter" && active >= 0) { event.preventDefault(); event.stopPropagation(); choose(list.children[active].textContent); }
    else if (event.key === "Escape") close();
  }, true);
  input.addEventListener("blur", () => { clearTimeout(timer); controller?.abort(); close(); });
}

export function initAddressAutocomplete(ids) {
  ids.forEach(id => attach(document.getElementById(id)));
}
