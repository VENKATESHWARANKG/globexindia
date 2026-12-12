import { api, guard, go, reveal } from "./trucker-api.js";
import { CONFIGURED } from "./supabase-client.js";
import { wireMobileLogin, accountFields } from "./mobile.js";

// Background slideshow: a new truck every 3 seconds.
const SLIDE_MS = 3000;
const slides = [...document.querySelectorAll(".tk-slide")];
const chips = [...document.querySelectorAll(".tk-brands span")];

// Load the later photos straight away so each one is ready before its turn.
for (const slide of slides) {
  const url = slide.dataset.bg;
  if (!url) continue;
  const img = new Image();
  img.onload = () => {
    slide.style.backgroundImage = `url('${url}')`;
    delete slide.dataset.bg;
  };
  img.src = url;
}

if (slides.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  let current = 0;
  setInterval(() => {
    if (document.hidden) return;
    const next = (current + 1) % slides.length;
    if (slides[next].dataset.bg) return; // photo not loaded yet, try again next tick
    slides[current].classList.remove("is-active");
    slides[next].classList.add("is-active");
    for (const chip of chips) chip.classList.toggle("is-active", chip.dataset.brand === slides[next].dataset.brand);
    current = next;
  }, SLIDE_MS);
}

// Mobile number, plus a password once the site uses the real database.
wireMobileLogin({
  form: document.getElementById("login-form"),
  input: document.getElementById("mobile"),
  box: document.getElementById("phone-box"),
  msg: document.getElementById("login-msg"),
  account: CONFIGURED ? accountFields() : null,
  async onValid(digits, password, creating) {
    await (creating ? api.signUp(digits, password) : api.signIn(digits, password));
    // Registered captains go to the dashboard, new ones to registration.
    go((await api.me()) ? "dashboard" : "register");
  },
});

// Already signed in? Skip straight to the right page.
guard("login")
  .then((state) => state && reveal())
  .catch(() => reveal());
