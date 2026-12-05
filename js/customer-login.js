import { customer } from "./customer-api.js";
import { wireMobileLogin } from "./mobile.js";

if (customer.mobile()) location.replace("dashboard/");
else document.body.classList.remove("tk-wait");

wireMobileLogin({
  form: document.getElementById("login-form"),
  input: document.getElementById("mobile"),
  box: document.getElementById("phone-box"),
  msg: document.getElementById("login-msg"),
  onValid(digits) {
    customer.signIn(digits);
    location.assign("dashboard/");
  },
});
