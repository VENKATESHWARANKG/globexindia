// Mobile number login shared by the captain and customer login pages. With
// Supabase set up it also takes a password; without it the number alone signs
// in (kept in this browser tab only). There is no OTP step.

/** The 10 digits of what was typed, accepting a pasted +91 or leading 0. */
export const digitsOf = (value) => {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 10);
};

/** An error message for the digits, or "". */
export const checkMobile = (digits) => {
  if (digits.length === 0) return "Enter your mobile number.";
  if (digits.length < 10) return "Enter all 10 digits of your mobile number.";
  if (!/^[6-9]/.test(digits)) return "Indian mobile numbers start with 6, 7, 8 or 9.";
  if (/^(\d)\1{9}$/.test(digits)) return "Enter a real mobile number.";
  return "";
};

export const formatMobile = (m) => `+91 ${m.slice(0, 5)} ${m.slice(5)}`;

/**
 * Wires a login form with a mobile field; calls onValid(digits, password, creating)
 * when it passes. With `account` (the password row, shown once the site uses
 * the real database) the form also asks for a password and lets a new visitor
 * switch to creating an account.
 */
export function wireMobileLogin({ form, input, box, msg, onValid, account }) {
  const showError = (text, field = input) => {
    msg.textContent = text;
    msg.className = text ? "tk-msg is-error" : "tk-msg";
    box.classList.toggle("has-error", Boolean(text) && field === input);
    for (const el of [input, account?.password]) {
      if (!el) continue;
      if (text && el === field) el.setAttribute("aria-invalid", "true");
      else el.removeAttribute("aria-invalid");
    }
    account?.password.classList.toggle("has-error", Boolean(text) && field === account.password);
  };
  const submit = form.querySelector('[type="submit"]');
  const idle = submit.textContent;
  let creating = false;
  const showMode = () => {
    account.lead.textContent = creating ? "Choose a password to create your account." : "Enter your mobile number and password.";
    account.password.autocomplete = creating ? "new-password" : "current-password";
    account.hint.hidden = !creating;
    account.modeText.textContent = creating ? "Already have an account?" : "New here?";
    account.modeSwitch.textContent = creating ? "Sign in" : "Create an account";
    submit.textContent = creating ? "Create account" : "Sign in";
  };
  if (account) {
    account.row.hidden = false;
    account.modeRow.hidden = false;
    for (const note of account.offlineNotes ?? []) note.hidden = true;
    account.modeSwitch.addEventListener("click", () => {
      creating = !creating;
      showError("");
      showMode();
      (input.value ? account.password : input).focus();
    });
    account.password.addEventListener("input", () => {
      if (account.password.classList.contains("has-error")) showError("");
    });
    showMode();
  }
  input.addEventListener("input", () => {
    const digits = digitsOf(input.value);
    input.value = digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
    if (box.classList.contains("has-error")) showError("");
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const digits = digitsOf(input.value);
    const problem = checkMobile(digits);
    if (problem) {
      showError(problem);
      input.focus();
      return;
    }
    const password = account?.password.value ?? "";
    if (account) {
      const bad = !password ? "Enter your password." : creating && password.length < 8 ? "Use at least 8 characters for your password." : "";
      if (bad) {
        showError(bad, account.password);
        account.password.focus();
        return;
      }
    }
    showError("");
    submit.disabled = true;
    if (account) submit.textContent = creating ? "Creating account..." : "Signing in...";
    try {
      await onValid(digits, password, creating);
    } catch (error) {
      showError(error.message, account && !/number already/.test(error.message) ? account.password : input);
      submit.disabled = false;
      if (account) showMode();
      else submit.textContent = idle;
    }
  });
}

/** The password row of a login page, for wireMobileLogin's `account`. */
export const accountFields = () => ({
  row: document.getElementById("password-row"),
  password: document.getElementById("password"),
  hint: document.getElementById("password-hint"),
  lead: document.getElementById("login-lead"),
  modeRow: document.getElementById("mode-row"),
  modeText: document.getElementById("mode-text"),
  modeSwitch: document.getElementById("mode-switch"),
  offlineNotes: document.querySelectorAll("[data-offline-note]"),
});
