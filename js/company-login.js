// Company login: field validation only. The email must belong to an active user
// on the Users page; the password is only checked for length and never stored.
import { session } from "./company-store.js";

const form = document.getElementById("login-form");
const msg = document.getElementById("login-msg");

const RULES = {
  email: (v) => (!v ? "Enter your work email." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "Enter a valid email address."),
  password: (v) => (!v ? "Enter your password." : v.length < 8 ? "The password must be at least 8 characters." : ""),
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

form.addEventListener("submit", (event) => {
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
  try {
    session.signIn(email.toLowerCase());
  } catch (error) {
    mark(form.elements.email, error.message);
    form.elements.email.focus();
    return;
  }
  location.assign("dashboard/");
});

if (session.get()) location.replace("dashboard/");
else document.body.classList.remove("tk-wait");
