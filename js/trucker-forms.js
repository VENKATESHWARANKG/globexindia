// Field checks shared by the captain and customer forms. Rules are looked up by input name.
import { cleanVehicleNumber, dayOffset } from "./trucker-api.js";

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

const today = () => dayOffset(0);
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_FILE_BYTES = 5 * 1024 * 1024;

// Each rule gets the trimmed value and the input, and returns an error message or "".
const RULES = {
  owner_name: (v) => (v.length < 2 ? "Enter your full name." : ""),
  address: (v) => (v.length < 3 ? "Enter your city and address." : ""),
  tax_number: (v) => (v && !GSTIN.test(v.toUpperCase().replace(/\s/g, "")) ? "Enter a valid 15-character GSTIN, or leave it blank." : ""),
  vehicle_number: (v) => (cleanVehicleNumber(v) ? "" : "Enter a valid vehicle number, for example TN-09-AB-1234."),
  capacity_t: (v) => (v && !(Number(v) > 0 && Number(v) <= 100) ? "Enter the capacity in tonnes, up to 100." : ""),
  spent_on: (v) => (!v ? "Choose the date." : v > today() ? "The date cannot be in the future." : ""),
  amount: (v) => (!(Number(v) > 0) ? "Enter the amount." : Number(v) > 1000000 ? "Enter an amount up to 10,00,000." : ""),
  odometer_km: (v) => (v && !(Number(v) >= 0 && Number(v) <= 9999999) ? "Enter a valid odometer reading." : ""),
  doc_number: (v) => (v.length < 3 ? "Enter the document number." : ""),
  expiry_date: (v) => (!v ? "Choose the expiry date." : ""),
  // Customer portal
  party_name: (v) => (v.length < 2 ? "Enter your company name." : ""),
  contact_person: (v) => (v.length < 2 ? "Enter the contact person's name." : ""),
  email: (v) => (v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "Enter a valid email address, or leave it blank." : ""),
  city: (v) => (v.length < 2 ? "Enter your city." : ""),
  from_city: (v) => (v.length < 2 ? "Enter the pickup city." : ""),
  from_line: (v) => (v.length < 3 ? "Enter the pickup address." : ""),
  to_city: (v) => (v.length < 2 ? "Enter the delivery city." : ""),
  to_line: (v) => (v.length < 3 ? "Enter the delivery address." : ""),
  goods: (v) => (v.length < 2 ? "Say what is being moved." : ""),
  weight_t: (v) => (!(Number(v) >= 0.1 && Number(v) <= 1000) ? "Enter a weight between 0.1 and 1000 tonnes." : ""),
  pickup_date: (v) => (!v ? "Choose the pickup date." : v < today() ? "Choose today or a later date." : ""),
  // Help and complaints (both portals)
  ticket_category: (v) => (!v ? "Choose what it is about." : ""),
  ticket_subject: (v) => (v.length < 5 ? "Enter a short subject." : ""),
  ticket_details: (v) => (v.length < 10 ? "Describe what went wrong, in a sentence or two." : ""),
  doc_file: (v, input) => {
    const file = input.files?.[0];
    if (!file) return "";
    if (!FILE_TYPES.includes(file.type)) return "Choose a PDF, JPG or PNG file.";
    if (file.size > MAX_FILE_BYTES) return "The file must be 5 MB or smaller.";
    return "";
  },
};

function mark(input, message) {
  const field = input.closest(".tk-field");
  let note = field.querySelector(".field-error");
  if (message) {
    if (!note) {
      note = document.createElement("span");
      note.className = "field-error";
      note.id = `${input.id}-error`;
      field.appendChild(note);
    }
    note.textContent = message;
    field.classList.add("has-error");
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", note.id);
  } else {
    note?.remove();
    field.classList.remove("has-error");
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
  }
}

/** Checks every field, shows messages, and returns the first bad input (or null). */
export function validate(form) {
  let firstBad = null;
  for (const input of form.querySelectorAll(".tk-field input, .tk-field select, .tk-field textarea")) {
    const value = input.type === "file" ? input.value : input.value.trim();
    const message = RULES[input.name]?.(value, input) ?? "";
    mark(input, message);
    if (message && !firstBad) firstBad = input;
  }
  return firstBad;
}

/** Tidies fields as the captain leaves them and clears errors once fixed. */
export function wire(form) {
  // Clearing a form also clears any error messages left on it.
  form.addEventListener("reset", () => {
    for (const input of form.querySelectorAll(".tk-field.has-error input, .tk-field.has-error select, .tk-field.has-error textarea")) mark(input, "");
  });
  form.addEventListener("change", (event) => event.target.dispatchEvent(new Event("input", { bubbles: true })));
  form.addEventListener("input", (event) => {
    const input = event.target;
    if (input.closest(".tk-field.has-error") && !(RULES[input.name]?.(input.value.trim(), input) ?? "")) mark(input, "");
  });
  form.addEventListener("focusout", (event) => {
    const input = event.target;
    if (input.name === "vehicle_number") input.value = cleanVehicleNumber(input.value) || input.value.toUpperCase().trim();
    if (input.name === "tax_number" && input.value) input.value = input.value.toUpperCase().replace(/\s/g, "");
  });
}

/** The truck fields of a form, in the shape the API expects. */
export function truckValues(form) {
  const tonnes = form.elements.capacity_t.value.trim();
  return {
    vehicle_number: cleanVehicleNumber(form.elements.vehicle_number.value),
    vehicle_type: form.elements.vehicle_type.value,
    make_model: form.elements.make_model.value.trim(),
    capacity_kg: tonnes ? Math.round(Number(tonnes) * 1000) : null,
  };
}

export function setMsg(target, text, kind) {
  target.textContent = text;
  target.className = `tk-msg${kind ? ` is-${kind}` : ""}`;
}
