// The moving part of a festival theme (see festival.js): Santa's sleigh for
// Christmas, crackers for Diwali and New Year, a mango-leaf toran for Ugadi,
// bats for Halloween, colour splashes for Holi, and things drifting down the
// page for the rest. Everything is drawn into one layer that ignores clicks.
// play() returns a function that stops the show.

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Snow, petals, stars... drifting down for as long as the show runs. */
function falling(layer, bits, colors) {
  const count = window.innerWidth < 700 ? 10 : 18;
  for (let i = 0; i < count; i++) {
    const bit = el("i", "fest-bit", bits[i % bits.length]);
    bit.style.left = `${((i * 61) % 100) + Math.random() * 2}%`;
    bit.style.fontSize = `${12 + ((i * 7) % 12)}px`;
    bit.style.animationDuration = `${9 + ((i * 5) % 9)}s`;
    bit.style.animationDelay = `${-((i * 3) % 12)}s`;
    bit.style.setProperty("--sway", `${(i % 2 ? 1 : -1) * (14 + ((i * 11) % 26))}px`);
    bit.style.color = colors[i % colors.length];
    layer.append(bit);
  }
}

/** One cracker: a streak climbs from the bottom, then bursts into a ring of sparks that droop and fade. */
function burst(layer, colors, x = rand(10, 90), y = rand(12, 55)) {
  const color = pick(colors);
  const rocket = el("i", "fest-rocket");
  rocket.style.left = `${x}%`;
  rocket.style.color = color;
  layer.append(rocket);
  const climb = rocket.animate([{ top: "100%", opacity: 1 }, { top: `${y}%`, opacity: 0.2 }], { duration: 650, easing: "cubic-bezier(.2,.7,.3,1)" });
  climb.onfinish = () => {
    rocket.remove();
    const sparks = 36; // two rings: 24 outside, 12 inside
    const size = rand(90, 170);
    for (let i = 0; i < sparks; i++) {
      const spark = el("i", "fest-spark");
      spark.style.left = `${x}%`;
      spark.style.top = `${y}%`;
      spark.style.color = i % 4 ? color : "#fff";
      layer.append(spark);
      const inner = i >= 24;
      const angle = ((inner ? i - 24 : i) / (inner ? 12 : 24)) * Math.PI * 2 + (inner ? 0.26 : 0);
      const reach = size * (inner ? 0.55 : 1);
      const dx = Math.cos(angle) * reach;
      const dy = Math.sin(angle) * reach;
      spark.animate(
        [
          { transform: "translate(0, 0) scale(1)", opacity: 1, easing: "cubic-bezier(.1,.7,.3,1)" },
          { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1, offset: 0.55, easing: "ease-in" },
          { transform: `translate(${dx * 1.1}px, ${dy * 1.1 + 46}px) scale(.2)`, opacity: 0 },
        ],
        { duration: rand(1500, 1900) }
      ).onfinish = () => spark.remove();
    }
  };
}

/** Crackers going off one after another, with a few at once now and then. */
function crackers(layer, colors) {
  const fire = () => {
    burst(layer, colors);
    if (Math.random() < 0.35) setTimeout(() => burst(layer, colors), 220);
  };
  fire();
  const timer = setInterval(fire, 800);
  return () => clearInterval(timer);
}

/** Santa's sleigh crossing the sky behind three reindeer, dropping presents on the way. */
function santa(layer) {
  const sleigh = el("div", "fest-santa");
  const team = el("span", "fest-santa-team", "🦌🦌🦌");
  const sled = el("span", "fest-santa-sled", "🛷");
  sled.append(el("span", "fest-santa-rider", "🎅"), el("span", "fest-santa-sack", "🎁"));
  sleigh.append(team, sled, el("span", "fest-santa-call", "Ho ho ho!"));
  layer.append(sleigh);
  const timer = setInterval(() => {
    const box = sled.getBoundingClientRect();
    if (box.right < 0 || box.left > window.innerWidth) return;
    const gift = el("i", "fest-gift", pick(["🎁", "🎁", "🍬", "⭐"]));
    gift.style.left = `${box.left + box.width / 2}px`;
    gift.style.top = `${box.bottom - 10}px`;
    layer.append(gift);
    gift.animate(
      [{ transform: "translateY(0) rotate(0deg)", opacity: 1 }, { transform: `translate(${rand(-40, 40)}px, ${window.innerHeight - box.bottom + 40}px) rotate(${rand(-220, 220)}deg)`, opacity: 0.9 }],
      { duration: rand(2200, 3200), easing: "cubic-bezier(.4,0,.9,.6)" }
    ).onfinish = () => gift.remove();
  }, 900);
  return () => clearInterval(timer);
}

/** A toran of mango leaves and marigolds strung across the top of the page, swaying. */
function toran(layer) {
  const string = el("div", "fest-toran");
  const count = Math.max(10, Math.round(window.innerWidth / 46));
  for (let i = 0; i < count; i++) {
    const leaf = el("i", i % 4 === 3 ? "fest-marigold" : "fest-leaf");
    leaf.style.animationDelay = `${-(i % 5) * 0.4}s`;
    string.append(leaf);
  }
  layer.append(string);
}

/** Bats swooping across and a ghost or two floating up. */
function bats(layer) {
  const fly = () => {
    const bat = el("i", "fest-bat", "🦇");
    const fromLeft = Math.random() < 0.5;
    const top = rand(8, 60);
    bat.style.top = `${top}%`;
    bat.style.fontSize = `${rand(20, 38)}px`;
    layer.append(bat);
    const w = window.innerWidth;
    bat.animate(
      [
        { transform: `translate(${fromLeft ? -60 : w + 60}px, 0)` },
        { transform: `translate(${w / 2}px, ${rand(-90, 90)}px)` },
        { transform: `translate(${fromLeft ? w + 60 : -60}px, ${rand(-40, 40)}px)` },
      ],
      { duration: rand(3500, 6000), easing: "ease-in-out" }
    ).onfinish = () => bat.remove();
  };
  const rise = () => {
    const ghost = el("i", "fest-ghost", "👻");
    ghost.style.left = `${rand(5, 90)}%`;
    layer.append(ghost);
    ghost.animate(
      [{ transform: "translateY(0)", opacity: 0 }, { opacity: 0.85, offset: 0.2 }, { transform: `translate(${rand(-60, 60)}px, -70vh)`, opacity: 0 }],
      { duration: rand(5000, 7000), easing: "ease-out" }
    ).onfinish = () => ghost.remove();
  };
  fly();
  rise();
  const timers = [setInterval(fly, 1300), setInterval(rise, 3200)];
  // Bottom right, clear of the greeting on the left.
  for (const right of [84, 150]) {
    const pumpkin = el("i", "fest-pumpkin", "🎃");
    pumpkin.style.right = `${right}px`;
    layer.append(pumpkin);
  }
  return () => timers.forEach(clearInterval);
}

/** Clouds of colour thrown onto the page, as at Holi. */
function splashes(layer, colors) {
  const throwColor = () => {
    const blob = el("i", "fest-splash");
    const size = rand(120, 280);
    blob.style.cssText = `left:${rand(0, 92)}%;top:${rand(5, 80)}%;width:${size}px;height:${size}px;color:${pick(colors)}`;
    layer.append(blob);
    blob.animate([{ transform: "scale(.1)", opacity: 0.75 }, { transform: "scale(1)", opacity: 0.5, offset: 0.35 }, { transform: "scale(1.25)", opacity: 0 }], { duration: rand(1800, 2600), easing: "ease-out" }).onfinish = () => blob.remove();
  };
  throwColor();
  const timer = setInterval(throwColor, 450);
  return () => clearInterval(timer);
}

/** Diyas along the bottom of the page, flames flickering. */
function diyas(layer) {
  const row = el("div", "fest-diyas");
  const count = window.innerWidth < 700 ? 5 : 9;
  for (let i = 0; i < count; i++) {
    const diya = el("i", null, "🪔");
    diya.style.animationDelay = `${-(i % 4) * 0.3}s`;
    row.append(diya);
  }
  layer.append(row);
}

const RAINBOW = ["#ff3d8b", "#19b5fe", "#ffd43b", "#51cf66", "#b197fc", "#ff922b"];
const TRICOLOR = ["#ff9933", "#ffffff", "#138808"];

// What each festival puts on: each entry returns an optional stop function.
const SHOWS = {
  christmas: (layer) => [falling(layer, ["❄", "❅", "❆"], ["#ffffff", "#dbeeff"]), santa(layer)],
  newyear: (layer, f) => [falling(layer, ["✦", "✧", "★"], f.colors), crackers(layer, ["#f5c542", "#7c5cff", "#ff5d8f", "#4dd4ff"])],
  diwali: (layer) => [crackers(layer, ["#ffb300", "#e0218a", "#ff6b35", "#7c5cff", "#4dd4ff"]), diyas(layer), falling(layer, ["✨", "✦"], ["#ffb300", "#ffe08a"])],
  ugadi: (layer) => [toran(layer), falling(layer, ["🥭", "🌿", "🌼"], ["#3f9b4b"])],
  halloween: (layer) => [bats(layer)],
  holi: (layer) => [splashes(layer, RAINBOW), falling(layer, ["●"], RAINBOW)],
  dussehra: (layer, f) => [crackers(layer, [...f.colors, "#ffb300"]), falling(layer, ["✦"], f.colors)],
  pongal: (layer) => [toran(layer), falling(layer, ["🌾", "☀️"], ["#f2a900"])],
  eid: (layer, f) => [falling(layer, ["☾", "✦", "★"], f.colors)],
  onam: (layer) => [falling(layer, ["🌼", "🌸", "🌺"], ["#f2b705"])],
  ganesh: (layer) => [falling(layer, ["🌺", "🌼"], ["#e8590c"])],
  republic: (layer) => [falling(layer, ["▮", "●"], TRICOLOR)],
  independence: (layer) => [falling(layer, ["▮", "●"], TRICOLOR), crackers(layer, TRICOLOR)],
};

/** Starts the festival's show in a new layer on the page. Returns stop(), which fades it out and clears it away. */
export function play(id, festival) {
  const layer = el("div", "fest-sky");
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const stops = (SHOWS[id]?.(layer, festival) ?? []).filter(Boolean);
  return () => {
    stops.forEach((stop) => stop());
    layer.classList.add("is-ending");
    setTimeout(() => layer.remove(), 1600);
  };
}
