// Address suggestions while typing, from OpenStreetMap data via the public Photon service (photon.komoot.io).
// No key needed. The text typed into the address fields is sent to that service; manual entry always works.

const ENDPOINT = "https://photon.komoot.io/api/";
const MIN_CHARS = 4;
const DEBOUNCE_MS = 350;

/** Street, house number (if known) and town of a Photon feature, or null if it has no street (shop, bare city, ...). */
export function parseFeature(properties) {
  const p = properties || {};
  if (p.countrycode && p.countrycode !== "DE") return null;
  const street = p.street || (p.osm_key === "highway" ? p.name : "");
  if (!street) return null;
  const place = p.city || p.town || p.village || p.locality || p.district || "";
  return { street, number: p.housenumber || "", town: [p.postcode, place].filter(Boolean).join(" ") };
}

const formatLine = ({ street, number, town }) => [number ? `${street} ${number}` : street, town].filter(Boolean).join(", ");

/**
 * Suggestions for the typed text. An address always has a house number, so entries with one come first and
 * are the only ones shown when available. Otherwise the streets are offered: picking one completes the street
 * (plus the number already typed, if any) and the user adds the number.
 */
export function buildSuggestions(features, query) {
  const parsed = features.map(f => parseFeature(f.properties)).filter(Boolean);
  const complete = parsed.filter(a => a.number);
  if (complete.length) return [...new Set(complete.map(formatLine))].slice(0, 5).map(text => ({ text, value: text }));
  const typedNumber = /\b(\d+\s?[a-zA-Z]?)\s*$/.exec(query)?.[1]?.replace(/\s/g, "") || "";
  const seen = new Map();
  parsed.forEach(a => seen.set(`${a.street}|${a.town}`, a));
  return [...seen.values()].slice(0, 5).map(a => typedNumber
    ? { text: formatLine({ ...a, number: typedNumber }), value: formatLine({ ...a, number: typedNumber }) }
    : { text: formatLine(a), value: `${a.street} `, partial: true });
}

async function fetchSuggestions(query, signal) {
  const url = `${ENDPOINT}?${new URLSearchParams({ q: query, lang: "de", limit: "10" })}`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Photon ${response.status}`);
  const { features = [] } = await response.json();
  return buildSuggestions(features, query);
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

  let timer, controller, active = -1, latest = "", shown = [];

  const close = () => {
    list.hidden = true; active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };
  const highlight = index => {
    const items = [...list.children];
    active = items.length ? (index + items.length) % items.length : -1;
    items.forEach((li, i) => {
      li.classList.toggle("active", i === active);
      li.setAttribute("aria-selected", String(i === active));
    });
    if (active >= 0) input.setAttribute("aria-activedescendant", items[active].id);
  };
  const choose = suggestion => {
    input.value = suggestion.value;
    input.dispatchEvent(new Event("input", { bubbles: true }));   // same handling as typing: status, autosave
    close();
    if (suggestion.partial) input.setSelectionRange(input.value.length, input.value.length);   // continue with the house number
  };
  const show = suggestions => {
    if (!suggestions.length) { close(); return; }
    list.innerHTML = "";
    shown = suggestions;
    suggestions.forEach(({ text }, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.textContent = text;
      // mousedown instead of click: it fires before the input loses focus
      li.addEventListener("mousedown", event => { event.preventDefault(); choose(suggestions[i]); });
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
    else if (event.key === "Enter" && active >= 0) { event.preventDefault(); event.stopPropagation(); choose(shown[active]); }
    else if (event.key === "Escape") close();
  }, true);
  input.addEventListener("blur", () => { clearTimeout(timer); controller?.abort(); close(); });
}

export function initAddressAutocomplete(ids) {
  ids.forEach(id => attach(document.getElementById(id)));
}
