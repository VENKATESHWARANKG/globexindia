// "Help and complaints" in the customer and truck captain portals: a form that
// raises a complaint ticket and the list of the person's own tickets with the
// office's reply. Both pages use the same markup (ids ticket-form, tickets,
// ticket-msg, count-tickets) and pass in their own API calls.
import { TICKET_CATEGORIES, TICKET_STATUS, TICKET_TONES, TICKET_DONE } from "./company-schema.js";
import { validate, wire, setMsg } from "./trucker-forms.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const timeFmt = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const when = (value) => (value ? timeFmt.format(new Date(value)) : "-");

/**
 * Wires the form and returns render(), which reloads the list.
 * `raise(f)` and `list()` come from the portal's API; `trips()` returns the
 * person's trips as [id, label] pairs for the "About trip" choice.
 */
export function initTickets({ raise, list, trips }) {
  const form = $("ticket-form");
  const msg = $("ticket-msg");
  const f = form.elements;
  wire(form);
  f.ticket_category.append(new Option("Choose...", ""), ...Object.entries(TICKET_CATEGORIES).map(([value, label]) => new Option(label, value)));

  async function render() {
    const before = f.ticket_trip.value;
    f.ticket_trip.replaceChildren(new Option("Not about one trip", ""), ...(await trips()).map(([id, label]) => new Option(label, String(id))));
    if ([...f.ticket_trip.options].some((o) => o.value === before)) f.ticket_trip.value = before;

    const tickets = await list();
    $("count-tickets").textContent = tickets.filter((t) => !TICKET_DONE.includes(t.status)).length || "";
    const box = $("tickets");
    if (tickets.length === 0) return box.replaceChildren(el("p", "You have not raised any complaints.", "tk-empty"));
    box.replaceChildren(
      ...tickets.map((t) => {
        const card = el("article", null, "tk-ticket");
        const head = el("div", null, "tk-ticket-head");
        head.append(el("small", [t.ticket_no, when(t.created_at), TICKET_CATEGORIES[t.category] ?? t.category, t.trip_no ? `Trip ${t.trip_no}` : null].filter(Boolean).join(" · ")), el("span", TICKET_STATUS[t.status] ?? t.status, `tk-pill ${TICKET_TONES[t.status] ?? ""}`));
        card.append(head, el("h3", t.subject), el("p", t.description));
        if (t.resolution) {
          const reply = el("div", null, "tk-ticket-reply");
          reply.append(el("b", "Reply from GlobeExpress"), el("p", t.resolution));
          card.append(reply);
        } else card.append(el("p", "Our customer care team will reply here.", "tk-note"));
        return card;
      })
    );
  }

  form.addEventListener("input", () => setMsg(msg, "", ""));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const firstBad = validate(form);
    if (firstBad) {
      setMsg(msg, "Please fix the highlighted fields.", "error");
      return firstBad.focus();
    }
    const send = form.querySelector('[type="submit"]');
    send.disabled = true;
    try {
      const ticket = await raise({ trip_id: f.ticket_trip.value, category: f.ticket_category.value, subject: f.ticket_subject.value.trim(), description: f.ticket_details.value.trim() });
      form.reset();
      await render();
      setMsg(msg, `Ticket ${ticket.ticket_no} raised. Our customer care team will reply below.`, "ok");
    } catch (error) {
      setMsg(msg, error.message, "error");
    } finally {
      send.disabled = false;
    }
  });

  return render;
}
