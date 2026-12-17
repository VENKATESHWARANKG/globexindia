import { initQuoteForm } from "./quote-form.js";
import { initHeroCard } from "./hero-card.js";

document.documentElement.classList.add("js");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const header = document.getElementById("site-header");
const toggle = document.getElementById("nav-toggle");
const nav = document.getElementById("site-nav");

// Mobile menu.
const setMenu = (open) => {
  nav.classList.toggle("is-open", open);
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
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

// Items inside a [data-stagger] group come in one after another.
for (const group of document.querySelectorAll("[data-stagger]")) {
  [...group.children].forEach((child, index) => {
    child.style.transitionDelay = `${index * 120}ms`;
  });
}

// Fade sections in as they enter the viewport; load the quote photo when it gets close.
const revealItems = document.querySelectorAll(".reveal");
const lazyBackgrounds = document.querySelectorAll("[data-bg-lazy]");
const showBackground = (el) => {
  el.style.backgroundImage = `url('${el.dataset.bgLazy}')`;
  delete el.dataset.bgLazy;
};
if ("IntersectionObserver" in window) {
  const bgObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        showBackground(entry.target);
        bgObserver.unobserve(entry.target);
      }
    },
    { rootMargin: "600px 0px" }
  );
  lazyBackgrounds.forEach((el) => bgObserver.observe(el));
} else {
  lazyBackgrounds.forEach(showBackground);
}

if ("IntersectionObserver" in window && !reduceMotion) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        el.classList.add("is-visible");
        observer.unobserve(el);
        // Drop the stagger delay once the entrance is over so hover effects respond at once.
        setTimeout(() => (el.style.transitionDelay = ""), 1400);
      }
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  revealItems.forEach((item) => observer.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add("is-visible"));
}

// The ticker loops without a jump because its items are repeated once.
const tickerTrack = document.querySelector("#ticker .ticker-track");
if (tickerTrack) tickerTrack.append(...[...tickerTrack.children].map((item) => item.cloneNode(true)));

// Scroll-driven motion: page progress bar, header hide/show, hero and photo parallax, the steps progress line.
const scrollBar = document.getElementById("scroll-bar");
const toTop = document.getElementById("to-top");
const heroMedia = document.getElementById("hero-media");
const parallaxItems = [...document.querySelectorAll("[data-parallax]")];
const stepsLine = document.getElementById("steps-line");
const steps = [...document.querySelectorAll("#flow li")];
const sectionLinks = [...nav.querySelectorAll('a[href^="#"]')];
const sections = sectionLinks.map((link) => document.querySelector(link.getAttribute("href")));
let lastY = window.scrollY;
let ticking = false;

const onFrame = () => {
  ticking = false;
  const y = window.scrollY;
  const vh = window.innerHeight;

  // Thin bar across the top shows how far down the page you are; the back-to-top button comes in after the hero.
  const room = document.documentElement.scrollHeight - vh;
  if (scrollBar) scrollBar.style.setProperty("--sp", room > 0 ? Math.min(1, y / room).toFixed(4) : 0);
  if (toTop) toTop.classList.toggle("is-on", y > vh * 0.9);

  // Header slides away on the way down and returns on the way up.
  const menuOpen = nav.classList.contains("is-open");
  if (!menuOpen && Math.abs(y - lastY) > 6) {
    header.classList.toggle("is-hidden", y > lastY && y > 160);
    lastY = y;
  }

  // Underline the nav link of the section in view.
  let currentIndex = -1;
  sections.forEach((section, index) => {
    if (section && section.getBoundingClientRect().top <= vh * 0.4) currentIndex = index;
  });
  sectionLinks.forEach((link, index) => link.classList.toggle("is-current", index === currentIndex));

  if (stepsLine) {
    const rect = stepsLine.getBoundingClientRect();
    const progress = Math.min(1, Math.max(0, (vh * 0.85 - rect.top) / (vh * 0.5)));
    stepsLine.style.setProperty("--p", reduceMotion ? 1 : progress.toFixed(3));
    steps.forEach((step, index) => step.classList.toggle("is-on", progress >= (index + 0.5) / steps.length));
  }

  if (reduceMotion) return;
  if (heroMedia && y < vh * 1.2) heroMedia.style.transform = `translate3d(0, ${(y * 0.22).toFixed(1)}px, 0)`;
  for (const item of parallaxItems) {
    const rect = item.getBoundingClientRect();
    if (rect.bottom < -200 || rect.top > vh + 200) continue;
    const offset = rect.top + rect.height / 2 - vh / 2;
    item.style.translate = `0 ${(-offset * Number(item.dataset.parallax)).toFixed(1)}px`;
  }
};
const requestFrame = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(onFrame);
};
window.addEventListener("scroll", requestFrame, { passive: true });
window.addEventListener("resize", requestFrame);
onFrame();

document.getElementById("year").textContent = new Date().getFullYear();

initQuoteForm();
initHeroCard();
