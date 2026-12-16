// The floating card on the main page hero: track a trip, or start a quote.
// Trips are read from the same store the portals use (this browser, for now).
import { db } from "./company-store.js";
import { attachPinPicker, placeName } from "./pin-picker.js";

const STATUS = {
  PLANNED: ["Planned", ""],
  LOADING: ["Loading", "is-live"],
  IN_TRANSIT: ["In transit", "is-live"],
  UNLOADING: ["Unloading", "is-live"],
  DELIVERED: ["Delivered", "is-done"],
  CANCELLED: ["Cancelled", "is-off"],
};
const KINDS = {
  trip: { label: "Trip number", hint: "Enter your trip number", column: "shipment_no" },
  lr: { label: "LR number", hint: "Enter your LR number", column: "lr_number" },
  order: { label: "Order number", hint: "Enter your order number", column: "order_no" },
  awb: { label: "AWB number", hint: "Enter your AWB number", column: "awb_number" },
};

/** Where the Book a truck card leaves the route for the customer portal's booking form. */
export const BOOK_DRAFT = "globeexpress-book-draft";

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const key = (value) => String(value ?? "").replace(/[\s/-]/g, "").toUpperCase();
const day = (value) => (value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null);

function findTrip(column, number) {
  try {
    const wanted = key(number);
    return db.rows("shipment").find((s) => s[column] && key(s[column]) === wanted) ?? null;
  } catch {
    return null;
  }
}

function tripCard(trip) {
  const [label, tone] = STATUS[trip.status] ?? [trip.status, ""];
  const city = (id) => db.get("party_address", id)?.city;
  const card = el("div", "hc-trip");
  const top = el("div", "hc-trip-top");
  top.append(el("strong", "", trip.shipment_no), el("b", `hc-pill ${tone}`, label));
  card.append(top);
  const from = city(trip.from_address_id), to = city(trip.to_address_id);
  if (from && to) card.append(el("span", "", `${from} to ${to}`));
  const when =
    trip.status === "DELIVERED" ? ["Delivered", day(trip.delivered_at)]
    : trip.status === "CANCELLED" ? null
    : trip.expected_at ? ["Expected", day(trip.expected_at)]
    : ["Pickup", day(trip.shipment_date)];
  if (when?.[1]) card.append(el("span", "", `${when[0]} ${when[1]}`));
  return card;
}

function show(box, content, isError = false) {
  box.replaceChildren(...(typeof content === "string" ? [document.createTextNode(content)] : [content]));
  box.classList.toggle("is-error", isError);
  box.hidden = false;
}

export function initHeroCard() {
  const card = document.getElementById("hero-card");
  if (!card) return;

  // Tabs
  const tabs = [...card.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    }
    if (focus) tab.focus();
  };
  for (const tab of tabs) {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      select(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length], true);
    });
  }

  // Track
  const track = document.getElementById("hc-track-form");
  const number = track.elements.number;
  const result = document.getElementById("hc-track-result");
  const kind = () => KINDS[track.elements.by.value];
  track.addEventListener("change", (event) => {
    if (event.target.name !== "by") return;
    number.placeholder = kind().hint;
    track.querySelector('label[for="hc-track-no"]').textContent = kind().label;
    result.hidden = true;
    number.removeAttribute("aria-invalid");
  });
  number.addEventListener("input", () => number.removeAttribute("aria-invalid"));
  track.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = number.value.trim();
    if (!value) {
      number.setAttribute("aria-invalid", "true");
      show(result, `${kind().hint}.`, true);
      number.focus();
      return;
    }
    const trip = findTrip(kind().column, value);
    if (trip) show(result, tripCard(trip));
    else show(result, `We could not find a trip with that ${kind().label.replace(/^[A-Z][a-z]/, (m) => m.toLowerCase())}. Check the number, or call us.`, true);
  });

  // Book: pick the two PIN codes, then carry them to the customer portal's booking form.
  const ship = document.getElementById("hc-ship-form");
  const shipNote = document.getElementById("hc-ship-result");
  const pickers = ["from", "to"].map((name) => attachPinPicker(ship.elements[name], document.getElementById(`hc-${name}-list`)));
  const place = (p) => (p.area ? `${placeName(p)} ${p.pin}` : p.pin);
  ship.addEventListener("input", (event) => {
    event.target.removeAttribute("aria-invalid");
    shipNote.hidden = true;
  });
  ship.addEventListener("submit", (event) => {
    event.preventDefault();
    const fields = [ship.elements.from, ship.elements.to];
    const places = pickers.map((p) => p.value());
    const bad = fields[places.findIndex((p) => !p)];
    if (bad) {
      bad.setAttribute("aria-invalid", "true");
      show(shipNote, `Choose the ${bad === fields[0] ? "pickup" : "delivery"} area from the list, or type its 6-digit PIN code.`, true);
      bad.focus();
      return;
    }
    // The customer portal picks this up on its booking form. Its login page
    // sends a signed-in customer straight on, keeping the #book.
    sessionStorage.setItem(BOOK_DRAFT, JSON.stringify({ from: place(places[0]), to: place(places[1]) }));
    location.assign("customer/#book");
  });
}
