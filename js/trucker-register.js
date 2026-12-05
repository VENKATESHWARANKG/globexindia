import { api, guard, go, reveal, pageError, formatMobile } from "./trucker-api.js";
import { validate, wire, truckValues, setMsg } from "./trucker-forms.js";

const form = document.getElementById("reg-form");
const msg = document.getElementById("reg-msg");
const submit = document.getElementById("reg-submit");

document.getElementById("sign-out").addEventListener("click", async () => {
  await api.signOut();
  go("login");
});

wire(form);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  setMsg(msg, "", "");
  const firstBad = validate(form);
  if (firstBad) {
    setMsg(msg, "Please fix the highlighted fields.", "error");
    firstBad.focus();
    return;
  }
  submit.disabled = true;
  submit.textContent = "Saving...";
  try {
    await api.register({
      owner_name: form.elements.owner_name.value.trim(),
      business_name: form.elements.business_name.value.trim(),
      address: form.elements.address.value.trim(),
      tax_number: form.elements.tax_number.value.trim().toUpperCase(),
      ...truckValues(form),
    });
    go("dashboard");
  } catch (error) {
    setMsg(msg, error.message, "error");
    submit.disabled = false;
    submit.textContent = "Complete registration";
  }
});

const state = await guard("register").catch(pageError);
if (state) {
  document.getElementById("reg-mobile").textContent = formatMobile(state.mobile);
  reveal();
  form.elements.owner_name.focus();
}
