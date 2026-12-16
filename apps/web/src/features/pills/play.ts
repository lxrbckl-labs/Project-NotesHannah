import Matter from "matter-js";

/**
 * The falling pills (Alex, 2026-12-15): click one of the small pill drawings anywhere in the app and it
 * drops out of its place, tumbles to the bottom of the window and lies there on top of everything else.
 * Fallen pills pile up, and can be picked up and thrown. "Tidy up" puts every one back.
 *
 * How: the drawing she clicked stays where it is but is made invisible, so the page does not move. A copy
 * of it goes on a see-through layer over the whole app and follows a body in a small physics world whose
 * floor and walls are the edges of the window. The layer itself takes no clicks, only the pills on it do,
 * so a pill never blocks a button it is lying on.
 *
 * This file is loaded on the first click (components/art/pills.tsx), so the physics library costs nothing
 * until someone plays.
 */

const { Bodies, Body, Composite, Engine } = Matter;

interface Loose {
  body: Matter.Body;
  /** The copy on the layer. */
  el: HTMLElement;
  /** The drawing in the page that it was lifted from. */
  home: Element;
  w: number;
  h: number;
}

const WALL = 200;
let engine: Matter.Engine | null = null;
let layer: HTMLDivElement | null = null;
let tidy: HTMLButtonElement | null = null;
let walls: Matter.Body[] = [];
const loose: Loose[] = [];
let frame = 0;
let last = 0;
/** How long nothing has moved, and how many pills are in her hand. */
let quiet = 0;
/** How long every pill has been in a bottle. */
let bottled = 0;
let held = 0;
/** The longest single step of the physics, in milliseconds. */
const STEP = 4;

/**
 * Two open pill bottles stand on the floor from the moment she finds out the pills fall (Alex,
 * 2026-12-15), for the pills to drop or be thrown into. They stand in the empty margins beside the page's
 * column, one each side, never over what she is reading; where a window leaves no margin they are small,
 * faint, and pushed to the edges. Each is drawn in two parts: the vial behind the pills and its label in
 * front of them, so a pill inside looks inside. Their sides are solid; the floor is the bottom.
 */
interface Bottle {
  back: HTMLDivElement;
  front: HTMLDivElement;
}
interface Spot {
  /** The inside of the bottle, in window pixels. */
  left: number;
  right: number;
  top: number;
}
const bottles: Bottle[] = [];
let spots: Spot[] = [];
const BOTTLE_HUES = ["orange", "teal"] as const;
const GLASS = 6;
const RIM = 14;

function makeBottle(hue: string): Bottle {
  const back = document.createElement("div");
  back.dataset.hue = hue;
  back.dataset.testid = "pill-bottle";
  back.style.cssText = "position:absolute;left:0;top:0;pointer-events:none";
  const front = document.createElement("div");
  front.dataset.hue = hue;
  front.style.cssText =
    "position:absolute;left:0;top:0;box-sizing:border-box;pointer-events:none;overflow:hidden;" +
    "border:2px solid var(--tone-text);border-radius:3px;" +
    "background:color-mix(in srgb, var(--color-surface) 90%, transparent);" +
    "color:var(--tone-text);font:700 15px/1 var(--font-display, inherit);padding:7px 0 0 9px";
  front.textContent = "Rx";
  for (const width of ["70%", "46%"]) {
    const line = document.createElement("span");
    line.style.cssText = `display:block;height:2.5px;width:${width};margin-top:6px;border-radius:2px;background:var(--tone-text);opacity:0.75`;
    front.appendChild(line);
  }
  return { back, front };
}

/** The vial: a tinted body with a rounded base, a threaded rim around its open mouth, and its cap beside it. */
function drawVial(w: number, h: number, cap: "left" | "right" | null): string {
  const stroke = 'stroke="var(--tone-text)" stroke-width="2"';
  const r = 12;
  const body = `M${GLASS / 2} ${RIM}V${h - r - 1}a${r} ${r} 0 0 0 ${r} ${r}H${w - GLASS / 2 - r}a${r} ${r} 0 0 0 ${r} ${-r}V${RIM}`;
  const threads = [5, 9]
    .map(
      (y) =>
        `<path d="M3 ${y}H${w - 3}" stroke="var(--tone-border)" stroke-width="1.5" stroke-linecap="round"/>`,
    )
    .join("");
  // The cap lies on the floor, leaning on the bottle's outer side.
  const capW = 34;
  const capArt =
    cap === null
      ? ""
      : `<g transform="translate(${cap === "left" ? -capW - 6 : w + 6} ${h - 19}) rotate(${cap === "left" ? -8 : 8} ${capW / 2} 9)">` +
        `<rect x="0" y="0" width="${capW}" height="17" rx="4" fill="var(--color-surface)" ${stroke}/>` +
        [7, 13, 19, 25]
          .map(
            (x) =>
              `<path d="M${x} 4v9" stroke="var(--tone-border)" stroke-width="1.5" stroke-linecap="round"/>`,
          )
          .join("") +
        "</g>";
  return (
    `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;overflow:visible" aria-hidden="true">` +
    `<path d="${body}" fill="color-mix(in srgb, var(--tone-solid) 26%, transparent)" ${stroke} stroke-linejoin="round"/>` +
    `<rect x="1" y="1" width="${w - 2}" height="${RIM - 1}" rx="4" fill="color-mix(in srgb, var(--tone-solid) 40%, var(--color-surface))" ${stroke}/>` +
    threads +
    `<path d="M${GLASS + 6} ${RIM + 10}V${h * 0.34}" stroke="var(--color-surface)" stroke-width="3" stroke-linecap="round" opacity="0.45"/>` +
    capArt +
    "</svg>"
  );
}

/** The empty margins beside the page's column: where a bottle may stand without covering the page. */
function margins(w: number): { left: [number, number]; right: [number, number]; roomy: boolean } {
  const main = document.querySelector("main")?.getBoundingClientRect();
  const page = document.querySelector("main [data-page]");
  const from = Math.max(0, main?.left ?? 0);
  const to = Math.min(w, main && main.width > 0 ? main.right : w);
  if (page) {
    const box = page.getBoundingClientRect();
    const style = getComputedStyle(page);
    const inLeft = box.left + (Number.parseFloat(style.paddingLeft) || 0);
    const inRight = box.right - (Number.parseFloat(style.paddingRight) || 0);
    if (inLeft - from >= 96 && to - inRight >= 96) {
      return { left: [from, inLeft], right: [inRight, to], roomy: true };
    }
  }
  return { left: [from, from + 100], right: [to - 100, to], roomy: false };
}

/** Stand the bottles on the floor and return their solid sides. */
function placeBottles(w: number, floor: number): Matter.Body[] {
  if (!layer) return [];
  const gap = margins(w);
  const sides: Matter.Body[] = [];
  spots = [];
  const still = { isStatic: true, friction: 0.5, restitution: 0.2, chamfer: { radius: 2 } };
  BOTTLE_HUES.forEach((hue, i) => {
    const [from, to] = i === 0 ? gap.left : gap.right;
    // As wide as its margin allows, and always wide enough for a capsule lying on its side.
    const inner = Math.round(Math.max(72, Math.min(108, to - from - GLASS * 2 - 20)));
    const outer = inner + GLASS * 2;
    const tall = Math.round(inner * 1.3) + RIM;
    let bottle = bottles[i];
    if (!bottle) {
      bottle = makeBottle(hue);
      bottles[i] = bottle;
      layer?.prepend(bottle.back);
      layer?.appendChild(bottle.front);
      // They rise from the floor, the second a moment after the first.
      for (const part of [bottle.back, bottle.front]) {
        part.animate?.([{ translate: `0 ${tall + 30}px` }, { translate: "0 0" }], {
          duration: 520,
          delay: i * 120,
          easing: "cubic-bezier(0.2, 0.9, 0.3, 1.15)",
          fill: "backwards",
        });
      }
    }
    const outerLeft = Math.round(from + (to - from - outer) / 2);
    const left = outerLeft + GLASS;
    const top = floor - tall;
    const room = i === 0 ? outerLeft - from : to - (outerLeft + outer);
    bottle.back.innerHTML = drawVial(outer, tall, room >= 44 ? (i === 0 ? "left" : "right") : null);
    bottle.back.style.transform = `translate(${outerLeft}px, ${top}px)`;
    bottle.front.style.width = `${outer - 2}px`;
    bottle.front.style.height = `${Math.round(tall * 0.4)}px`;
    bottle.front.style.transform = `translate(${outerLeft + 1}px, ${top + Math.round(tall * 0.36)}px)`;
    // With no margin to stand in they are over the page: faint, so it still reads through them.
    for (const part of [bottle.back, bottle.front]) part.style.opacity = gap.roomy ? "1" : "0.55";
    spots.push({ left, right: left + inner, top });
    sides.push(
      Bodies.rectangle(left - GLASS / 2, top + tall / 2, GLASS, tall, still),
      Bodies.rectangle(left + inner + GLASS / 2, top + tall / 2, GLASS, tall, still),
    );
  });
  return sides;
}

/** Where the bottles stand (for tests). */
export const bottleSpots = () => spots;

function buildWalls() {
  if (!engine) return;
  Composite.remove(engine.world, walls);
  const w = window.innerWidth;
  // On a phone the floor is the top of the tab bar, so a pill never lies on a tab and blocks it.
  const bar = document.querySelector('[data-testid="tab-bar"]')?.getBoundingClientRect();
  const h = (bar && bar.height > 0 ? bar.top : window.innerHeight) - 2;
  const still = { isStatic: true, friction: 0.6, restitution: 0.2 };
  walls = [
    Bodies.rectangle(w / 2, h + WALL / 2, w + WALL * 2, WALL, still),
    Bodies.rectangle(-WALL / 2, h / 2, WALL, h * 4, still),
    Bodies.rectangle(w + WALL / 2, h / 2, WALL, h * 4, still),
    ...placeBottles(w, h),
  ];
  Composite.add(engine.world, walls);
  run();
}

function setUp() {
  if (engine && layer) return;
  // Solid pills that stack: the engine checks more carefully than its default for bodies pushed into
  // each other, and no body is ever put to sleep (a sleeping pill can be left resting inside another).
  engine = Engine.create({
    positionIterations: 14,
    velocityIterations: 10,
    constraintIterations: 4,
  });
  engine.gravity.y = 1.2;
  layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.dataset.testid = "pill-layer";
  layer.style.cssText =
    "position:fixed;inset:0;z-index:79;pointer-events:none;overflow:hidden;contain:strict";
  document.body.appendChild(layer);

  tidy = document.createElement("button");
  tidy.type = "button";
  tidy.textContent = "Tidy up the pills";
  tidy.dataset.testid = "pill-tidy";
  tidy.style.cssText =
    "position:fixed;left:50%;top:calc(7.5rem + env(safe-area-inset-top));transform:translateX(-50%);z-index:79;" +
    "padding:0.35rem 0.9rem;border-radius:999px;border:1px solid var(--color-border);" +
    "background:var(--color-surface);color:var(--color-text-muted);font:inherit;font-size:0.8125rem;" +
    "box-shadow:var(--shadow-card);cursor:pointer";
  tidy.addEventListener("click", tidyUp);
  document.body.appendChild(tidy);

  window.addEventListener("resize", buildWalls);
  buildWalls();
}

function paint() {
  for (const p of loose) {
    const { x, y } = p.body.position;
    p.el.style.transform = `translate(${x - p.w / 2}px, ${y - p.h / 2}px) rotate(${p.body.angle}rad)`;
  }
}

function step(now: number) {
  frame = 0;
  if (!engine) return;
  // A hidden tab gives one very long frame: never let a pill jump through the floor.
  const dt = Math.min(now - last, 32);
  last = now;
  tick(dt);
  paint();
  if (settle(dt)) return;
  // Once every pill has been still for a moment, stop asking for frames: nothing is moving.
  if (quiet < 1500 || held > 0) nextFrame();
}

/**
 * Move the world on. Small steps, several to a frame: a pill is only some 20 pixels thick, and in one big
 * step a fast one would pass straight through another instead of landing on it.
 */
function tick(ms: number) {
  if (!engine) return;
  const steps = Math.max(1, Math.ceil(ms / STEP));
  for (let i = 0; i < steps; i++) Engine.update(engine, ms / steps);
}

/** Count how long nothing has moved, and end the game if it is won. True when it ended. */
function settle(dt: number): boolean {
  // A pile never lies perfectly still: pills resting on each other tremble a little, so "still" is slow.
  const moving = loose.some((p) => p.body.speed > 0.3 || Math.abs(p.body.angularVelocity) > 0.02);
  if (moving) quiet = 0;
  else quiet += dt;
  // Won once every pill has been inside a bottle for a moment, whether or not the pile has stopped
  // trembling. (Waiting for stillness meant a full bottle never counted.)
  if (held === 0 && won()) bottled += dt;
  else bottled = 0;
  if (bottled < 700) return false;
  finish();
  return true;
}

/**
 * Won: no pill is left in the page, and every one of them lies in a bottle (Alex, 2026-12-15).
 */
function won(): boolean {
  if (!loose.length || !layer) return false;
  if (leftOnPage().length) return false;
  return loose.every(inBottle);
}

/** The pills drawn on the page that she has not dropped and could: shown, and inside the window. */
function leftOnPage(): Element[] {
  const out: Element[] = [];
  for (const pill of document.querySelectorAll("[data-pill]:not([data-pill-gone])")) {
    if (layer?.contains(pill)) continue;
    const box = pill.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue;
    if (
      box.bottom < 0 ||
      box.top > window.innerHeight ||
      box.right < 0 ||
      box.left > window.innerWidth
    )
      continue;
    const shown = (
      pill as Element & { checkVisibility?: (o?: object) => boolean }
    ).checkVisibility?.({
      opacityProperty: true,
      visibilityProperty: true,
    });
    if (shown === false) continue;
    out.push(pill);
  }
  return out;
}

/** In a bottle: its middle is between the sides and below the rim. */
function inBottle(p: Loose): boolean {
  const { x, y } = p.body.position;
  return spots.some((spot) => x > spot.left - 2 && x < spot.right + 2 && y > spot.top - 2);
}

/**
 * The end of the game: the bottles and the pills in them slide down out of the window and are gone. The
 * pills do not come back to the page until it is opened again, and the pills rest as they do when time
 * runs out, without the notice: she finished, nobody has to tell her to stop.
 */
function finish() {
  const gone = layer;
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  if (playTimer) clearTimeout(playTimer);
  playTimer = null;
  startRest();
  tidy?.remove();
  const drop = window.innerHeight;
  const slides = gone
    ? [...gone.children].map((el) =>
        (el as HTMLElement).animate?.([{ translate: "0 0" }, { translate: `0 ${drop}px` }], {
          duration: 750,
          delay: 250,
          easing: "cubic-bezier(0.5, 0, 0.9, 0.4)",
          fill: "forwards",
        }),
      )
    : [];
  const last = slides.find(Boolean);
  // Let go of the world now; the picture is taken away once it has slid out.
  clear(false, false);
  if (last) {
    last.finished.then(() => gone?.remove()).catch(() => gone?.remove());
    // A browser that never finishes the slide (a background tab) still clears the picture away.
    setTimeout(() => gone?.remove(), 1500);
  } else gone?.remove();
}

/** Something changed (a drop, a throw, a new window size): start the clock again and keep drawing. */
function run() {
  quiet = 0;
  nextFrame();
}

function nextFrame() {
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(step);
}

/** How far a drawing is turned, from its own CSS (the app tilts its pills with `rotate`). */
function tiltOf(el: Element): number {
  const style = getComputedStyle(el);
  const turn = /(-?[\d.]+)(deg|rad|turn)/.exec(style.rotate ?? "");
  let angle = 0;
  if (turn) {
    const n = Number(turn[1]);
    angle = turn[2] === "deg" ? (n * Math.PI) / 180 : turn[2] === "turn" ? n * 2 * Math.PI : n;
  }
  const m = /matrix\(([^)]+)\)/.exec(style.transform ?? "");
  if (m) {
    const [a = 1, b = 0] = (m[1] ?? "").split(",").map(Number);
    angle += Math.atan2(b, a);
  }
  return angle;
}

/** Pick a fallen pill up and throw it. */
function makeThrowable(p: Loose) {
  let pointer: number | null = null;
  let grab = { x: 0, y: 0 };
  let trail: { x: number; y: number; t: number }[] = [];
  p.el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    pointer = e.pointerId;
    p.el.setPointerCapture(e.pointerId);
    grab = { x: e.clientX - p.body.position.x, y: e.clientY - p.body.position.y };
    trail = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    held += 1;
    Body.setStatic(p.body, true);
    p.el.style.cursor = "grabbing";
  });
  p.el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== pointer) return;
    Body.setPosition(p.body, { x: e.clientX - grab.x, y: e.clientY - grab.y });
    trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (trail.length > 5) trail.shift();
    paint();
    run();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    held = Math.max(0, held - 1);
    p.el.style.cursor = "grab";
    Body.setStatic(p.body, false);
    const first = trail[0];
    const lastPoint = trail[trail.length - 1];
    if (first && lastPoint && lastPoint.t > first.t) {
      // Pixels per millisecond over the last few moves, as the engine's per-step speed, capped.
      const scale = 16 / (lastPoint.t - first.t);
      const cap = (v: number) => Math.max(-40, Math.min(40, v));
      Body.setVelocity(p.body, {
        x: cap((lastPoint.x - first.x) * scale),
        y: cap((lastPoint.y - first.y) * scale),
      });
      Body.setAngularVelocity(p.body, cap((lastPoint.x - first.x) * scale) * 0.01);
    }
    run();
  };
  p.el.addEventListener("pointerup", release);
  p.el.addEventListener("pointercancel", release);
  // A hold that ends any other way (a menu, the window losing the pointer) still lets go, or the game
  // would wait for ever for a hand that is no longer there.
  p.el.addEventListener("lostpointercapture", release);
}

/**
 * Play has a limit, so the pills do not eat her study time (Alex, 2026-12-15). From the first pill she
 * drops she has PLAY_MS. Then every pill goes back, a notice says "Do your work.", and the pills do nothing
 * when clicked until REST_MS has passed. The rest is remembered in this browser, so a reload does not
 * start play again.
 */
export const PLAY_MS = 60_000;
// On the local test build the rest is one minute, so the lock can be tried without a half hour's wait.
export const REST_MS = import.meta.env.DEV ? 60_000 : 30 * 60_000;
export const REST_KEY = "notes-pills-rest";
let playTimer: ReturnType<typeof setTimeout> | null = null;

function resting(): boolean {
  try {
    return Date.now() < Number(localStorage.getItem(REST_KEY) ?? 0);
  } catch {
    return false;
  }
}

function startRest() {
  try {
    localStorage.setItem(REST_KEY, String(Date.now() + REST_MS));
  } catch {
    // A private window: the rest lasts until the page is reloaded.
  }
}

function timeIsUp() {
  playTimer = null;
  tidyUp();
  startRest();
  const notice = document.createElement("div");
  notice.setAttribute("role", "status");
  notice.dataset.testid = "pill-notice";
  notice.textContent = "Do your work.";
  notice.style.cssText =
    "position:fixed;right:1rem;bottom:calc(1rem + env(safe-area-inset-bottom));z-index:80;" +
    "padding:0.75rem 1rem;border-radius:var(--radius-card,0.75rem);border:1px solid var(--color-border);" +
    "background:var(--color-surface);color:var(--color-text);font:inherit;font-weight:600;" +
    "box-shadow:var(--shadow-pop)";
  document.body.appendChild(notice);
  setTimeout(() => notice.remove(), 8000);
}

/** Let one pill drawing fall. `round` is a tablet (a disc); the others are capsule shaped. */
export function drop(home: SVGSVGElement, round: boolean) {
  if (home.dataset.pillGone || resting()) return;
  setUp();
  if (!playTimer) playTimer = setTimeout(timeIsUp, PLAY_MS);
  if (!engine || !layer) return;
  const box = home.getBoundingClientRect();
  // Its own size, before any tilt: the box on screen is larger when it is turned.
  const w = home.clientWidth || box.width;
  const h = home.clientHeight || box.height;
  if (w < 4 || h < 4) return;
  const angle = tiltOf(home);
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;

  const el = home.cloneNode(true) as SVGSVGElement;
  el.removeAttribute("data-pill-gone");
  // The copy keeps the drawing's colours, and drops what placed it in the page.
  el.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;margin:0;inset:auto;left:0;top:0;rotate:none;translate:none;scale:none;opacity:1;visibility:visible;pointer-events:auto;cursor:grab;touch-action:none;will-change:transform;filter:drop-shadow(0 2px 3px rgb(0 0 0 / 0.25))`;
  // Above the jars, behind their labels.
  layer.insertBefore(el, bottles[0]?.front ?? null);

  home.dataset.pillGone = "1";
  home.style.visibility = "hidden";

  // The body is the full size of the drawing, and allowed almost no overlap (slop), so pills rest edge
  // to edge. A capsule is a box with fully rounded ends.
  const shape = {
    restitution: 0.3,
    friction: 0.7,
    frictionStatic: 0.9,
    frictionAir: 0.012,
    density: 0.002,
    slop: 0.01,
    angle,
  };
  const body = round
    ? Bodies.circle(x, y, Math.min(w, h) / 2, shape)
    : Bodies.rectangle(x, y, w, h, { ...shape, chamfer: { radius: h / 2 - 0.5, quality: 8 } });
  // A small push and spin, a different one each time, so no two fall the same way.
  Body.setVelocity(body, { x: (Math.random() - 0.5) * 5, y: -2 - Math.random() * 3 });
  Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.3);
  Composite.add(engine.world, body);

  const p: Loose = { body, el: el as unknown as HTMLElement, home, w, h };
  loose.push(p);
  makeThrowable(p);
  paint();
  run();
}

/** Put every pill back where it came from. */
export function tidyUp() {
  clear(true, true);
}

/** Take the game down. `restore` shows the pills in the page again; `removeLayer` takes the picture away. */
function clear(restore: boolean, removeLayer: boolean) {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  for (const p of loose) {
    if (removeLayer) p.el.remove();
    // The page may have been redrawn or left since: then there is nothing to show again.
    if (restore && (p.home instanceof SVGElement || p.home instanceof HTMLElement)) {
      p.home.style.visibility = "";
      delete p.home.dataset.pillGone;
    }
  }
  loose.length = 0;
  bottled = 0;
  bottles.length = 0;
  spots = [];
  held = 0;
  // Tidying by hand does not win more time: the clock runs from the first pill until play ends.
  window.removeEventListener("resize", buildWalls);
  if (removeLayer) layer?.remove();
  tidy?.remove();
  layer = null;
  tidy = null;
  engine = null;
  walls = [];
}

/** Move the world on by this many milliseconds without waiting for the screen (for tests). */
export function advance(ms: number) {
  for (let t = 0; t < ms; t += 16) {
    tick(16);
    if (settle(16)) return;
  }
  paint();
}

/** Start from nothing: no pills out and no clock running (for tests). */
export function resetPlay() {
  if (playTimer) clearTimeout(playTimer);
  playTimer = null;
  tidyUp();
}

// On the local test build, a way to see from the console why the game has or has not ended.
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as { __pills?: object }).__pills = {
    advance,
    state: () => ({
      loose: loose.length,
      held,
      bottled,
      quiet,
      running: frame !== 0,
      leftOnPage: leftOnPage().map((el) => {
        const box = el.getBoundingClientRect();
        return [
          Math.round(box.left),
          Math.round(box.top),
          el.parentElement?.className.slice(0, 50),
        ];
      }),
      inBottle: loose.map(inBottle),
      at: loose.map((p) => [Math.round(p.body.position.x), Math.round(p.body.position.y)]),
      spots,
    }),
    put: (i: number, x: number, y: number) => {
      const p = loose[i];
      if (!p) return;
      Body.setPosition(p.body, { x, y });
      Body.setVelocity(p.body, { x: 0, y: 0 });
      run();
    },
  };
}

/** How many are loose right now (for tests). */
export const looseCount = () => loose.length;
