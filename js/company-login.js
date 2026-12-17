// Company login. The email must belong to an active user on the Users page.
// With Supabase set up, the password is checked by Supabase Auth. In the
// browser it is only checked for length and never stored.
import { session, db, sampleUsers, ONLINE } from "./company-store.js";
import { ROLES } from "./company-schema.js";

const form = document.getElementById("login-form");
const msg = document.getElementById("login-msg");

const RULES = {
  email: (v) => (!v ? "Enter your work email." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "Enter a valid email address."),
  password: (v) => (!v ? "Enter your password." : !ONLINE && v.length < 8 ? "The password must be at least 8 characters." : ""),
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
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", note.id);
  } else {
    note?.remove();
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
  }
  field.classList.toggle("has-error", Boolean(message));
}

form.addEventListener("input", (event) => {
  const input = event.target;
  const value = input.name === "email" ? input.value.trim() : input.value;
  if (input.closest(".has-error") && !RULES[input.name](value)) mark(input, "");
  msg.textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = form.elements.email.value.trim();
  const problems = [
    [form.elements.email, RULES.email(email)],
    [form.elements.password, RULES.password(form.elements.password.value)],
  ];
  for (const [input, message] of problems) mark(input, message);
  const firstBad = problems.find(([, message]) => message);
  if (firstBad) {
    msg.className = "tk-msg is-error";
    msg.textContent = "Please fix the highlighted fields.";
    firstBad[0].focus();
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  msg.className = "tk-msg";
  msg.textContent = ONLINE ? "Signing in…" : "";
  try {
    await session.signIn(email.toLowerCase(), form.elements.password.value);
  } catch (error) {
    msg.textContent = "";
    mark(form.elements.email, error.message);
    form.elements.email.focus();
    button.disabled = false;
    return;
  }
  location.assign("dashboard/");
});

await db.ready().catch(() => {});
// While the data is kept in this browser, list one sample login per role.
// Choosing one fills in the form. The browser does not check the password
// beyond its length, so any sample value will do.
const samples = sampleUsers();
if (samples.length) {
  const list = document.getElementById("sample-list");
  for (const u of samples) {
    const pick = document.createElement("button");
    pick.type = "button";
    pick.className = "tk-link";
    pick.textContent = u.email;
    pick.addEventListener("click", () => {
      form.elements.email.value = u.email;
      form.elements.password.value = "globeexpress";
      mark(form.elements.email, "");
      mark(form.elements.password, "");
      msg.textContent = "";
      for (const other of list.querySelectorAll("button")) other.removeAttribute("aria-pressed");
      pick.setAttribute("aria-pressed", "true");
      form.querySelector('[type="submit"]').focus();
    });
    const item = document.createElement("li");
    const role = document.createElement("span");
    role.textContent = ROLES[u.role].label;
    item.append(role, pick);
    list.append(item);
  }
  document.getElementById("sample-logins").hidden = false;
}
if (session.get()) location.replace("dashboard/");
else document.body.classList.remove("tk-wait");
