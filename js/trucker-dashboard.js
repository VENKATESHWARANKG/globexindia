import { api, guard, go, reveal, pageError, formatMobile, dayOffset, VEHICLE_TYPES, EXPENSE_TYPES, DOC_TYPES } from "./trucker-api.js";
import { validate, wire, truckValues, setMsg } from "./trucker-forms.js";
import { initTickets } from "./ticket-ui.js";
import { countUp } from "./motion.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const empty = (text) => el("p", text, "tk-empty");
const fillSelect = (select, options, keep = true) => {
  const before = select.value;
  select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
  if (keep && options.some(([value]) => value === before)) select.value = before;
};
/** Builds a table from column titles and rows of cell values (text or nodes). */
function table(columns, rows) {
  const t = el("table", null, "tk-table");
  const head = t.createTHead().insertRow();
  for (const c of columns) head.append(el("th", c.replace(/^#/, ""), c.startsWith("#") ? "num" : ""));
  const body = t.createTBody();
  for (const cells of rows) {
    const row = body.insertRow();
    cells.forEach((value, i) => {
      const cell = row.insertCell();
      if (columns[i].startsWith("#")) cell.className = "num";
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value ?? "-";
    });
  }
  const wrap = el("div", null, "tk-table-wrap");
  wrap.append(t);
  return wrap;
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const day = (value) => (value ? dateFmt.format(new Date(value)) : "-");
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("en-IN");

const STATUS = { PLANNED: ["Accepted", ""], LOADING: ["Loading", "is-warn"], IN_TRANSIT: ["In transit", "is-live"], UNLOADING: ["Unloading", "is-warn"], DELIVERED: ["Delivered", "is-done"], CANCELLED: ["Cancelled", "is-off"] };
const NEXT_STEP = { PLANNED: "Start loading", LOADING: "Dispatch", IN_TRANSIT: "Reached, unloading", UNLOADING: "Mark delivered" };
const isActive = (t) => t.status in NEXT_STEP;
const km = (t) => (t.distance_km ? number.format(t.distance_km) : "-");
const freight = (t) => (t.freight ? rupees.format(t.freight) : "To be confirmed");
const goods = (t) => [t.goods, t.weight_t != null ? `${t.weight_t} t` : null].filter(Boolean).join(" · ") || "-";
const sum = (list, key) => list.reduce((total, t) => total + (t[key] ?? 0), 0);

const KYC = {
  PENDING: ["", "KYC pending. ", "Add your licence and vehicle papers to start getting loads.", true],
  SUBMITTED: ["", "KYC under review. ", "We are checking your documents and will update you soon.", false],
  VERIFIED: ["is-ok", "KYC verified. ", "You are ready to take loads.", false],
  REJECTED: ["is-bad", "KYC needs attention. ", "Some documents were not accepted. Please submit them again.", true],
};

// Everything shown on the page, reloaded after each change.
const data = { mobile: "", profile: null, trucks: [], trips: [], loads: [], expenses: [], documents: [] };

async function refresh() {
  [data.profile, data.trucks, data.trips, data.loads, data.expenses, data.documents] = await Promise.all([
    api.me(), api.vehicles(), api.trips(), api.loads(), api.expenses(), api.documents(),
  ]);
  renderOverview();
  renderGoods();
  renderProfile();
  renderHistory();
  renderExpenses();
  renderDocuments();
  await renderTickets();
}

const renderTickets = initTickets({
  raise: (f) => api.raiseTicket(f),
  list: () => api.tickets(),
  trips: async () => [...data.trips].sort((a, b) => b.id - a.id).map((t) => [t.id, `${t.trip_no} · ${t.from} to ${t.to}`]),
});

// ------------------------------------------------------------------ Sidebar

const VIEWS = ["overview", "goods", "profile", "history", "expenses", "documents", "help"];
function showView() {
  const wanted = location.hash.slice(1);
  const view = VIEWS.includes(wanted) ? wanted : "overview";
  for (const name of VIEWS) $(`view-${name}`).hidden = name !== view;
  for (const link of document.querySelectorAll(".tk-side a")) {
    if (link.dataset.view === view) {
      link.setAttribute("aria-current", "page");
      link.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else link.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", showView);

// ---------------------------------------------------------------- Dashboard

function renderOverview() {
  const { profile, trucks, trips } = data;
  const active = trips.filter(isActive);
  const done = trips.filter((t) => t.status === "DELIVERED");

  $("user-mobile").textContent = formatMobile(data.mobile);
  $("hello").textContent = `Welcome, ${profile.owner_name || "Captain"}`;
  $("hello-sub").textContent = [profile.business_name, profile.address].filter(Boolean).join(" · ");
  const [tone, title, text, action] = KYC[profile.kyc_status] ?? KYC.PENDING;
  $("kyc-banner").className = `tk-banner ${tone}`;
  $("kyc-title").textContent = title;
  $("kyc-text").textContent = text;
  $("kyc-link").hidden = !action;

  $("stat-trucks").textContent = trucks.length;
  $("stat-active").textContent = active.length;
  $("stat-done").textContent = done.length;
  $("stat-km").textContent = number.format(sum(done, "distance_km"));
  $("stat-earn").textContent = rupees.format(sum(done, "freight"));
  countUp($("view-overview"));

  $("active-trips").replaceChildren(
    active.length === 0
      ? empty("No active trips. Accept a load under Active goods to start one.")
      : table(
          ["Trip", "Customer", "Route", "Goods", "Truck", "#Freight", "Status", ""],
          active.map((t) => {
            const button = el("button", NEXT_STEP[t.status], "btn btn-dark");
            button.type = "button";
            button.addEventListener("click", async () => {
              await api.advanceTrip(t.id);
              await refresh();
            });
            const [label, tone] = STATUS[t.status];
            return [t.trip_no, t.customer, `${t.from} → ${t.to}`, goods(t), t.vehicle_number, freight(t), el("span", label, `tk-pill ${tone}`), button];
          })
        )
  );

  const list = $("trucks");
  list.replaceChildren();
  list.className = trucks.length ? "tk-trucks" : "tk-empty";
  if (trucks.length === 0) list.textContent = "No trucks yet. Add your first truck.";
  for (const t of trucks) {
    const card = el("div", null, "tk-truck");
    const tonnes = t.capacity_kg ? `${Number(t.capacity_kg) / 1000} t` : null;
    const busy = active.some((trip) => trip.vehicle_number === t.vehicle_number);
    card.append(
      el("b", t.vehicle_number),
      el("span", [VEHICLE_TYPES[t.vehicle_type] ?? t.vehicle_type, tonnes].filter(Boolean).join(" · ")),
      el("span", t.make_model || "Make not added"),
      el("span", busy ? "On a trip" : "Available", `tk-pill ${busy ? "is-live" : "is-done"}`)
    );
    list.append(card);
  }
}

const addForm = $("add-form");
const addToggle = $("add-toggle");
wire(addForm);
addToggle.addEventListener("click", () => {
  addForm.hidden = !addForm.hidden;
  addToggle.setAttribute("aria-expanded", String(!addForm.hidden));
  addToggle.textContent = addForm.hidden ? "Add a truck" : "Cancel";
  if (!addForm.hidden) addForm.elements.vehicle_number.focus();
});
addForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setMsg($("add-msg"), "", "");
  const firstBad = validate(addForm);
  if (firstBad) return firstBad.focus();
  try {
    await api.addVehicle(truckValues(addForm));
    addForm.reset();
    addToggle.click();
    await refresh();
  } catch (error) {
    setMsg($("add-msg"), error.message, "error");
  }
});

// ------------------------------------------------------------- Active goods

const fFrom = $("f-from");
const fTo = $("f-to");
const fTruck = $("f-truck");

function renderGoods() {
  const { loads, trucks } = data;
  $("count-goods").textContent = loads.length || "";
  const cities = (key) => [...new Set(loads.map((l) => l[key]))].sort().map((c) => [c, c]);
  fillSelect(fFrom, [["", "Any location"], ...cities("from")]);
  fillSelect(fTo, [["", "Any location"], ...cities("to")]);
  fillSelect(fTruck, trucks.map((t) => [String(t.vehicle_id), `${t.vehicle_number} · ${VEHICLE_TYPES[t.vehicle_type] ?? t.vehicle_type}`]));

  const shown = loads.filter((l) => (!fFrom.value || l.from === fFrom.value) && (!fTo.value || l.to === fTo.value));
  const box = $("loads");
  if (shown.length === 0) {
    box.className = "";
    box.replaceChildren(empty(loads.length ? "No loads on this route. Try another location or clear the filters." : "No loads available right now."));
    return;
  }
  // Listed customer by customer.
  shown.sort((a, b) => a.customer.localeCompare(b.customer) || a.pickup_date.localeCompare(b.pickup_date));
  box.className = "tk-loads";
  box.replaceChildren(
    ...shown.map((l) => {
      const card = el("article", null, "tk-load");
      const details = el("dl");
      for (const [term, value] of [
        ["Goods", l.goods ?? "-"],
        ["Weight", l.weight_t != null ? `${l.weight_t} t` : "-"],
        ["Truck needed", l.truck ? VEHICLE_TYPES[l.truck] ?? l.truck : "Any"],
        ["Distance", l.distance_km ? `${number.format(l.distance_km)} km` : "-"],
        ["Pickup", day(l.pickup_date)],
      ]) details.append(el("dt", term), el("dd", value));
      const accept = el("button", "Accept load", "btn btn-accent");
      accept.type = "button";
      accept.addEventListener("click", async () => {
        try {
          await api.acceptLoad(l.id, fTruck.value);
          await refresh();
          setMsg($("goods-msg"), `Accepted ${l.from} → ${l.to} for ${l.customer}. It is under Active trips on the dashboard: update its status there as you load, dispatch and deliver.`, "ok");
        } catch (error) {
          setMsg($("goods-msg"), error.message, "error");
        }
      });
      const foot = el("div", null, "tk-load-foot");
      foot.append(l.freight ? el("b", rupees.format(l.freight)) : el("span", "Rate to be confirmed", "tk-rate"), accept);
      card.append(el("small", l.customer), el("h3", `${l.from} → ${l.to}`), details, foot);
      return card;
    })
  );
}
for (const select of [fFrom, fTo]) select.addEventListener("change", () => { setMsg($("goods-msg"), "", ""); renderGoods(); });
$("f-clear").addEventListener("click", () => {
  fFrom.value = "";
  fTo.value = "";
  setMsg($("goods-msg"), "", "");
  renderGoods();
});

// ------------------------------------------------------------------ Profile

const profileForm = $("profile-form");
wire(profileForm);
let profileLoaded = false;
function renderProfile() {
  $("p-mobile").value = formatMobile(data.mobile);
  if (profileLoaded) return; // do not overwrite what is being typed
  const p = data.profile;
  profileForm.elements.owner_name.value = p.owner_name ?? "";
  profileForm.elements.business_name.value = p.business_name ?? "";
  profileForm.elements.tax_number.value = p.tax_number ?? "";
  profileForm.elements.address.value = p.address ?? "";
  profileLoaded = true;
}
profileForm.addEventListener("input", () => setMsg($("profile-msg"), "", ""));
profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const firstBad = validate(profileForm);
  if (firstBad) {
    setMsg($("profile-msg"), "Please fix the highlighted fields.", "error");
    return firstBad.focus();
  }
  const f = profileForm.elements;
  await api.updateProfile({
    owner_name: f.owner_name.value.trim(),
    business_name: f.business_name.value.trim(),
    tax_number: f.tax_number.value.trim().toUpperCase(),
    address: f.address.value.trim(),
  });
  await refresh();
  setMsg($("profile-msg"), "Profile saved.", "ok");
});

// ------------------------------------------------------------------ History

function renderHistory() {
  const done = data.trips.filter((t) => t.status === "DELIVERED").sort((a, b) => (b.delivered_at ?? b.date).localeCompare(a.delivered_at ?? a.date));
  const totalKm = sum(done, "distance_km");
  const earned = sum(done, "freight");
  $("history-sub").textContent = done.length
    ? `${done.length} ${done.length === 1 ? "delivery" : "deliveries"} · ${number.format(totalKm)} km · ${rupees.format(earned)} earned`
    : "Completed deliveries will be listed here.";
  $("history").replaceChildren(
    done.length === 0
      ? empty("No deliveries yet.")
      : table(
          ["Delivered", "Trip", "Customer", "Route", "Goods", "Truck", "#Km", "#Freight", "Status"],
          done.map((t) => [day(t.delivered_at ?? t.date), t.trip_no, t.customer, `${t.from} → ${t.to}`, goods(t), t.vehicle_number, km(t), freight(t), el("span", "Delivered", "tk-pill is-done")])
        )
  );
}

// ----------------------------------------------------------------- Expenses

const expenseForm = $("expense-form");
const eFilter = $("e-filter");
wire(expenseForm);
fillSelect(expenseForm.elements.category, Object.entries(EXPENSE_TYPES));
fillSelect(eFilter, [["", "All categories"], ...Object.entries(EXPENSE_TYPES)]);
const resetExpenseDate = () => {
  expenseForm.elements.spent_on.max = dayOffset(0);
  expenseForm.elements.spent_on.value = dayOffset(0);
};
resetExpenseDate();

function renderExpenses() {
  fillSelect(expenseForm.elements.vehicle_number, data.trucks.map((t) => [t.vehicle_number, t.vehicle_number]));
  const all = [...data.expenses].reverse().sort((a, b) => b.spent_on.localeCompare(a.spent_on));
  const shown = all.filter((e) => !eFilter.value || e.category === eFilter.value);

  const totals = new Map();
  for (const e of all) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  const chips = [...totals].sort((a, b) => b[1] - a[1]).map(([category, sum]) => {
    const chip = el("span", `${EXPENSE_TYPES[category] ?? category}: `);
    chip.append(el("b", rupees.format(sum)));
    return chip;
  });
  if (all.length) {
    const total = el("span", "Total: ", "is-total");
    total.append(el("b", rupees.format(all.reduce((sum, e) => sum + e.amount, 0))));
    chips.unshift(total);
  }
  $("expense-totals").replaceChildren(...chips);

  $("expenses").replaceChildren(
    shown.length === 0
      ? empty(all.length ? "No expenses in this category." : "No expenses logged yet. Add your first one above.")
      : table(
          ["Date", "Category", "Truck", "Note", "#Odometer", "#Amount", ""],
          shown.map((e) => {
            const remove = el("button", "Delete", "tk-link");
            remove.type = "button";
            remove.setAttribute("aria-label", `Delete ${EXPENSE_TYPES[e.category]} expense of ${rupees.format(e.amount)}`);
            remove.addEventListener("click", async () => {
              await api.deleteExpense(e.id);
              await refresh();
            });
            return [day(e.spent_on), EXPENSE_TYPES[e.category] ?? e.category, e.vehicle_number, e.note || "-", e.odometer_km != null ? number.format(e.odometer_km) : "-", rupees.format(e.amount), remove];
          })
        )
  );
}
eFilter.addEventListener("change", renderExpenses);
expenseForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setMsg($("expense-msg"), "", "");
  const firstBad = validate(expenseForm);
  if (firstBad) return firstBad.focus();
  const f = expenseForm.elements;
  await api.addExpense({
    spent_on: f.spent_on.value,
    category: f.category.value,
    vehicle_number: f.vehicle_number.value,
    amount: Math.round(Number(f.amount.value) * 100) / 100,
    odometer_km: f.odometer_km.value ? Number(f.odometer_km.value) : null,
    note: f.note.value.trim(),
  });
  const keep = { category: f.category.value, truck: f.vehicle_number.value };
  expenseForm.reset();
  resetExpenseDate();
  await refresh();
  f.category.value = keep.category;
  f.vehicle_number.value = keep.truck;
  setMsg($("expense-msg"), "Expense added.", "ok");
});

// ---------------------------------------------------------------- Documents

const docForm = $("doc-form");
wire(docForm);
fillSelect(docForm.elements.doc_type, Object.entries(DOC_TYPES));
const syncDocTruck = () => {
  // A driving licence belongs to the captain, not to a truck.
  docForm.elements.vehicle_number.disabled = docForm.elements.doc_type.value === "LICENCE";
};
docForm.elements.doc_type.addEventListener("change", syncDocTruck);

function docStatus(expiry) {
  if (expiry < dayOffset(0)) return ["Expired", "is-off"];
  if (expiry <= dayOffset(30)) return ["Expiring soon", "is-warn"];
  return ["Valid", "is-done"];
}

function renderDocuments() {
  fillSelect(docForm.elements.vehicle_number, data.trucks.map((t) => [t.vehicle_number, t.vehicle_number]));
  syncDocTruck();
  const docs = [...data.documents].sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  $("documents").replaceChildren(
    docs.length === 0
      ? empty("No documents added yet. Start with your driving licence and RC book.")
      : table(
          ["Document", "For", "Number", "Expires", "File", "Status", ""],
          docs.map((d) => {
            const [label, tone] = docStatus(d.expiry_date);
            const remove = el("button", "Delete", "tk-link");
            remove.type = "button";
            remove.setAttribute("aria-label", `Delete ${DOC_TYPES[d.doc_type]} ${d.doc_number}`);
            remove.addEventListener("click", async () => {
              await api.deleteDocument(d.id);
              await refresh();
            });
            return [DOC_TYPES[d.doc_type] ?? d.doc_type, d.vehicle_number || "You", d.doc_number, day(d.expiry_date), d.file_name || "-", el("span", label, `tk-pill ${tone}`), remove];
          })
        )
  );
}
docForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setMsg($("doc-msg"), "", "");
  const firstBad = validate(docForm);
  if (firstBad) return firstBad.focus();
  const f = docForm.elements;
  const type = f.doc_type.value;
  const truck = type === "LICENCE" ? "" : f.vehicle_number.value;
  const numberValue = f.doc_number.value.trim().toUpperCase();
  if (data.documents.some((d) => d.doc_type === type && d.vehicle_number === truck && d.doc_number === numberValue)) {
    return setMsg($("doc-msg"), "This document is already in your list.", "error");
  }
  await api.addDocument({
    doc_type: type,
    vehicle_number: truck,
    doc_number: numberValue,
    expiry_date: f.expiry_date.value,
    file_name: f.doc_file.files[0]?.name ?? "",
  });
  docForm.reset();
  await refresh();
  setMsg($("doc-msg"), "Document added.", "ok");
});

// --------------------------------------------------------------------- Start

$("sign-out").addEventListener("click", async () => {
  await api.signOut();
  go("login");
});

const state = await guard("dashboard").catch(pageError);
if (state) {
  data.mobile = state.mobile;
  try {
    await refresh();
    showView();
    reveal();
  } catch (error) {
    pageError(error);
  }
}
