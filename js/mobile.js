// Mobile number field shared by the captain and customer login pages.
// Field validation only: there is no OTP step yet.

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

/** Wires a login form with one mobile field; calls onValid(digits) when it passes. */
export function wireMobileLogin({ form, input, box, msg, onValid }) {
  const showError = (text) => {
    msg.textContent = text;
    msg.className = text ? "tk-msg is-error" : "tk-msg";
    box.classList.toggle("has-error", Boolean(text));
    if (text) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  };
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
    try {
      await onValid(digits);
    } catch (error) {
      showError(error.message);
    }
  });
}
