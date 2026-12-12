import { customer } from "./customer-api.js";
import { CONFIGURED } from "./supabase-client.js";
import { wireMobileLogin, accountFields } from "./mobile.js";

wireMobileLogin({
  form: document.getElementById("login-form"),
  input: document.getElementById("mobile"),
  box: document.getElementById("phone-box"),
  msg: document.getElementById("login-msg"),
  account: CONFIGURED ? accountFields() : null,
  async onValid(digits, password, creating) {
    await (creating ? customer.signUp(digits, password) : customer.signIn(digits, password));
    location.assign("dashboard/");
  },
});

// Already signed in? Skip straight to the dashboard.
const mobile = await Promise.resolve(customer.mobile()).catch(() => null);
if (mobile) location.replace("dashboard/");
else document.body.classList.remove("tk-wait");
