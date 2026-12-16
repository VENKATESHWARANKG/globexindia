// Search-and-select for an India PIN code: type the six digits or an area name,
// then pick a post office from the list. Areas come live from India Post's
// public directory (api.postalpincode.in); nothing is stored on this site.
const API = "https://api.postalpincode.in";
const PIN = /^[1-9]\d{5}$/;
const MAX = 30;
const cache = new Map();

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

/** "Anna Nagar, Chennai", or just "Pune" when the post office is named after its district. */
export const placeName = (place) => (!place.district || place.area.toLowerCase() === place.district.toLowerCase() ? place.area : `${place.area}, ${place.district}`);

/** What to ask the directory for this text, or a hint when it is too short to search. */
function plan(text) {
  if (!text) return { hint: null };
  if (/^\d+$/.test(text)) {
    if (PIN.test(text)) return { path: `pincode/${text}` };
    return { hint: text.length < 6 && text[0] !== "0" ? "Type all 6 digits of the PIN code." : "That is not a valid PIN code." };
  }
  const name = text.replace(/[^\p{L}\p{N} .()-]/gu, "").trim();
  if (name.length < 3) return { hint: "Type 3 or more letters of the area name." };
  return { path: `postoffice/${encodeURIComponent(name)}` };
}

async function search(path, signal) {
  if (cache.has(path)) return cache.get(path);
  const response = await fetch(`${API}/${path}`, { signal });
  if (!response.ok) throw new Error(`Lookup failed (${response.status})`);
  const offices = (await response.json())?.[0]?.PostOffice ?? [];
  const seen = new Set();
  const places = [];
  for (const office of offices) {
    const place = { pin: String(office.Pincode ?? ""), area: String(office.Name ?? "").trim(), district: String(office.District ?? "").trim(), state: String(office.State ?? "").trim() };
    const id = `${place.pin}|${place.area.toLowerCase()}`;
    if (!PIN.test(place.pin) || !place.area || seen.has(id)) continue;
    seen.add(id);
    places.push(place);
  }
  cache.set(path, places);
  return places;
}

/**
 * Turns `input` into a PIN code picker that lists matches in `list` (a <ul>).
 * Returns { value() } giving the chosen place, a bare { pin } when six valid
 * digits were typed without choosing, or null.
 */
export function attachPinPicker(input, list) {
  let chosen = null, options = [], active = -1, timer = 0, request = null;

  const close = () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };
  const open = () => {
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  const note = (text) => {
    options = [];
    list.replaceChildren(el("li", "hc-opt-note", text));
    open();
  };
  const mark = (index) => {
    active = index;
    options.forEach((option, i) => option.node.setAttribute("aria-selected", String(i === index)));
    if (index < 0) return input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-activedescendant", options[index].node.id);
    options[index].node.scrollIntoView({ block: "nearest" });
  };
  const choose = (place) => {
    chosen = place;
    input.value = `${place.pin} · ${placeName(place)}`;
    input.removeAttribute("aria-invalid");
    close();
  };
  const render = (places) => {
    if (!places.length) return note("No area found. Check the spelling, or type the 6-digit PIN code.");
    options = places.slice(0, MAX).map((place, i) => {
      const node = el("li", "hc-opt");
      node.id = `${list.id}-${i}`;
      node.setAttribute("role", "option");
      node.append(el("b", "", place.pin), el("span", "", [placeName(place), place.state].filter(Boolean).join(", ")));
      return { place, node };
    });
    list.replaceChildren(...options.map((o) => o.node));
    if (places.length > MAX) list.append(el("li", "hc-opt-note", "Keep typing to narrow the list."));
    open();
    mark(-1);
  };

  const lookup = () => {
    request?.abort();
    const { path, hint } = plan(input.value.trim());
    if (!path) return hint ? note(hint) : close();
    note("Searching…");
    request = new AbortController();
    const mine = request;
    search(path, mine.signal).then(
      (places) => { if (mine === request) render(places); },
      (error) => { if (error.name !== "AbortError" && mine === request) note("Area search is not available right now. Type the 6-digit PIN code and continue."); },
    );
  };

  input.addEventListener("input", () => {
    chosen = null;
    clearTimeout(timer);
    timer = setTimeout(lookup, 300);
  });
  input.addEventListener("focus", () => { if (!chosen && input.value.trim()) lookup(); });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") return close();
    if (list.hidden || !options.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      mark(active < 0 ? (step > 0 ? 0 : options.length - 1) : (active + step + options.length) % options.length);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      choose(options[active].place);
    }
  });
  // mousedown, not click: it fires before the input loses focus and the list closes.
  list.addEventListener("mousedown", (event) => {
    event.preventDefault();
    const option = options.find((o) => o.node.contains(event.target));
    if (option) choose(option.place);
  });
  input.addEventListener("blur", () => {
    clearTimeout(timer);
    request?.abort();
    close();
  });

  return {
    value: () => chosen ?? (PIN.test(input.value.trim()) ? { pin: input.value.trim() } : null),
  };
}
