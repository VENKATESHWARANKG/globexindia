import { initQuoteForm } from "./quote-form.js";

document.documentElement.classList.add("js");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Header turns solid once the page is scrolled.
const header = document.getElementById("site-header");
const syncHeader = () => header.classList.toggle("is-solid", window.scrollY > 24);
syncHeader();
window.addEventListener("scroll", syncHeader, { passive: true });

// Mobile menu.
const toggle = document.getElementById("nav-toggle");
const nav = document.getElementById("site-nav");
const setMenu = (open) => {
  nav.classList.toggle("is-open", open);
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  if (open) header.classList.add("is-solid");
  else syncHeader();
};
toggle.addEventListener("click", () => setMenu(!nav.classList.contains("is-open")));
nav.addEventListener("click", (event) => {
  if (event.target.closest("a")) setMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setMenu(false);
});

// Hero background slideshow. Later slides load only when they are about to show.
const slides = [...document.querySelectorAll(".hero-slide")];
const loadSlide = (slide) =>
  new Promise((resolve) => {
    const url = slide.dataset.bg;
    if (!url) return resolve(true);
    const img = new Image();
    img.onload = () => {
      slide.style.backgroundImage = `url('${url}')`;
      delete slide.dataset.bg;
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });

if (slides.length > 1 && !reduceMotion) {
  let current = 0;
  setInterval(async () => {
    if (document.hidden) return;
    const next = (current + 1) % slides.length;
    if (!(await loadSlide(slides[next]))) return;
    slides[current].classList.remove("is-active");
    slides[next].classList.add("is-active");
    current = next;
  }, 7000);
}

// Fade sections in as they enter the viewport.
const revealItems = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window && !reduceMotion) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.15 }
  );
  revealItems.forEach((item) => observer.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add("is-visible"));
}

document.getElementById("year").textContent = new Date().getFullYear();

initQuoteForm();
