// Quote form on the main page. A valid request becomes a new lead, which the
// company portal lists under Leads. With Supabase set up it is added to the
// quote_request table (the public may only add rows, not read them); otherwise
// it is kept in this browser for the current session.
import { db } from "./company-store.js";
// import { CONFIGURED, client, run } from "./supabase-client.js";

const MESSAGES = {
  contact_name: "Enter your name.",
  company_name: "Enter your company name.",
  mobile_number: "Enter a valid mobile number.",
  email: "Enter a valid email address.",
  pickup_location: "Enter the pickup city or PIN code.",
  delivery_location: "Enter the delivery city or PIN code.",
  weight_tonnes: "Enter a weight between 0.1 and 1000 tonnes.",
  pickup_date: "Pick today or a later date.",
};

function localToday() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function setFieldError(input, message) {
  const field = input.closest(".field");
  if (!field) return;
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

function validate(form) {
  let firstBad = null;
  for (const input of form.querySelectorAll(".field input, .field select")) {
    if (typeof input.value === "string" && input.type !== "date") input.value = input.value.trim();
    const ok = input.checkValidity();
    setFieldError(input, ok ? "" : MESSAGES[input.name] || "Check this field.");
    if (!ok && !firstBad) firstBad = input;
  }
  return firstBad;
}

function buildRow(form) {
  const data = new FormData(form);
  const text = (name) => {
    const value = String(data.get(name) ?? "").trim();
    return value === "" ? null : value;
  };
  const weight = text("weight_tonnes");
  return {
    contact_name: text("contact_name"),
    company_name: text("company_name"),
    // Kept as 10 digits where possible, so the lead matches the customer who later signs in.
    mobile_number: (text("mobile_number") ?? "").replace(/[\s()-]/g, "").replace(/^(\+91|91|0)(?=\d{10}$)/, "") || null,
    email: text("email"),
    pickup_location: text("pickup_location"),
    delivery_location: text("delivery_location"),
    service_type: text("service_type"),
    cargo_description: text("cargo_description"),
    weight_tonnes: weight === null ? null : Number(weight),
    pickup_date: text("pickup_date"),
  };
}

async function saveQuote(row) {
  // API call switched off: the enquiry is kept in this browser as a lead.
  // if (CONFIGURED) {
  //   const sb = await client();
  //   await run(sb.from("quote_request").insert({ ...row, source: "WEBSITE", status: "NEW" }));
  //   return;
  // }
  db.insert("quote_request", { ...row, source: "WEBSITE", status: "NEW", quoted_amount: null, assigned_to_id: null, shipment_id: null, remarks: null });
}

export function initQuoteForm() {
  const form = document.getElementById("quote-form");
  if (!form) return;
  const status = document.getElementById("quote-status");
  const submit = document.getElementById("quote-submit");
  const done = document.getElementById("quote-done");
  const again = document.getElementById("quote-again");
  const dateInput = form.elements.pickup_date;

  dateInput.min = localToday();

  form.addEventListener("input", (event) => {
    const input = event.target;
    if (input.closest(".field.has-error") && input.checkValidity()) setFieldError(input, "");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.className = "form-status";
    status.textContent = "";

    const firstBad = validate(form);
    if (firstBad) {
      status.classList.add("is-error");
      status.textContent = "Please fix the highlighted fields.";
      firstBad.focus();
      return;
    }

    // A filled honeypot means a bot: pretend it worked and store nothing.
    const isBot = form.elements.website.value !== "";

    submit.disabled = true;
    submit.textContent = "Sending...";
    try {
      if (!isBot) await saveQuote(buildRow(form));
      form.hidden = true;
      done.hidden = false;
      done.querySelector("h3").setAttribute("tabindex", "-1");
      done.querySelector("h3").focus();
    } catch (error) {
      status.classList.add("is-error");
      console.error(error);
      status.textContent = "We could not save your request. Please try again, or call us.";
    } finally {
      submit.disabled = false;
      submit.textContent = "Get my quote";
    }
  });

  again.addEventListener("click", () => {
    form.reset();
    done.hidden = true;
    form.hidden = false;
    form.elements.contact_name.focus();
  });
}
