// Small motion helpers for the portal pages. The entrance and hover effects
// are plain CSS (css/trucker.css); this only counts the dashboard figures up.

const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Counts each whole-number dashboard figure up from zero the first time it
 * shows, and again only when the number changes. Amounts in rupees and other
 * formatted figures are left as they are.
 */
export function countUp(root = document) {
  if (still) return;
  for (const figure of root.querySelectorAll(".tk-stat b")) {
    const text = figure.textContent.trim();
    if (!/^\d{1,7}$/.test(text) || text === "0" || figure.dataset.counted === text) continue;
    figure.dataset.counted = text;
    const target = Number(text);
    const start = performance.now();
    figure.textContent = "0"; // start from zero at once, so the full figure never flashes first
    const step = (now) => {
      if (figure.dataset.counted !== text) return; // a newer figure took over
      const t = Math.min(1, (now - start) / 700);
      figure.textContent = t < 1 ? String(Math.round(target * (1 - (1 - t) ** 3))) : text;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
