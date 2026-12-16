import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Caplet, Capsule, PillBottle, Tablet } from "../../components/art/pills";
import {
  advance,
  bottleSpots,
  drop,
  looseCount,
  PLAY_MS,
  REST_KEY,
  REST_MS,
  resetPlay,
} from "./play";

afterEach(() => {
  resetPlay();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  document.querySelector('[data-testid="pill-notice"]')?.remove();
  cleanup();
  vi.unstubAllGlobals();
});

/** jsdom lays nothing out: give a drawing a size and a place, as a browser would. */
function place(el: Element, left: number, top: number, w: number, h: number) {
  Object.defineProperty(el, "clientWidth", { value: w, configurable: true });
  Object.defineProperty(el, "clientHeight", { value: h, configurable: true });
  el.getBoundingClientRect = () =>
    ({
      left,
      top,
      width: w,
      height: h,
      right: left + w,
      bottom: top + h,
      x: left,
      y: top,
    }) as DOMRect;
}

const yOf = (el: Element) =>
  Number(/translate\([^,]+,\s*(-?[\d.]+)px\)/.exec((el as HTMLElement).style.transform)?.[1]);

describe("the falling pills", () => {
  it("show no sign that they can be clicked", () => {
    const { container } = render(<Capsule />);
    const pill = container.querySelector("svg");
    expect(pill?.getAttribute("class")).not.toContain("cursor-pointer");
    expect(pill?.hasAttribute("title")).toBe(false);
    expect(pill?.hasAttribute("data-tip")).toBe(false);
    expect(pill?.getAttribute("role")).toBeNull();
  });

  it("only capsules, tablets and caplets can fall", () => {
    const { container } = render(
      <>
        <Tablet />
        <PillBottle />
      </>,
    );
    expect(container.querySelectorAll("[data-pill]").length).toBe(1);
  });

  it("a dropped pill leaves its place without moving the page, falls to the floor and stays in the window", () => {
    const { container } = render(<Capsule />);
    const pill = container.querySelector("svg") as SVGSVGElement;
    place(pill, 300, 50, 64, 28);
    drop(pill, false);
    expect(looseCount()).toBe(1);
    // Still in the page, only invisible: nothing around it shifts.
    expect(pill.isConnected).toBe(true);
    expect(pill.style.visibility).toBe("hidden");
    const copy = document.querySelector('[data-testid="pill-layer"] > svg') as Element;
    const start = yOf(copy);
    advance(8000);
    const rest = yOf(copy);
    expect(rest).toBeGreaterThan(start + 200);
    // At rest on the floor: its top edge is above the bottom of the window.
    expect(rest).toBeLessThan(window.innerHeight);
    advance(1000);
    expect(Math.abs(yOf(copy) - rest)).toBeLessThan(2);
  });

  it("two bottles stand on the floor once a pill has fallen, and a pill dropped over one ends up inside it", () => {
    // No sideways push, so it falls straight.
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { container } = render(
      <>
        <Tablet />
        <Tablet />
      </>,
    );
    const [first, pill] = [...container.querySelectorAll("svg")] as SVGSVGElement[];
    expect(document.querySelectorAll('[data-testid="pill-bottle"]').length).toBe(0);
    // The first pill she drops brings the bottles.
    place(first as Element, 500, 40, 32, 32);
    drop(first as SVGSVGElement, true);
    expect(document.querySelectorAll('[data-testid="pill-bottle"]').length).toBe(2);
    const [spot] = bottleSpots();
    expect(spot).toBeDefined();
    const mouth = spot as { left: number; right: number; top: number };
    place(pill as Element, (mouth.left + mouth.right) / 2 - 16, 40, 32, 32);
    drop(pill as SVGSVGElement, true);
    advance(9000);
    const layer = document.querySelector('[data-testid="pill-layer"]') as Element;
    const copy = [...layer.querySelectorAll(":scope > svg")].pop() as HTMLElement;
    const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(copy.style.transform);
    const x = Number(m?.[1]) + 16;
    const y = Number(m?.[2]) + 16;
    expect(x).toBeGreaterThan(mouth.left);
    expect(x).toBeLessThan(mouth.right);
    expect(y).toBeGreaterThan(mouth.top);
    // The pill is drawn in front of the vial and behind its label.
    const order = [...layer.children];
    const jar = layer.querySelector('[data-testid="pill-bottle"]') as Element;
    expect(order.indexOf(jar)).toBeLessThan(order.indexOf(copy));
    expect(order.indexOf(copy)).toBeLessThan(order.length - 2);
  });

  it("when every pill on the page is in a bottle the game ends: bottles and pills go, and the pills rest", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { container } = render(
      <>
        <Tablet />
        <Tablet />
      </>,
    );
    const [a, b] = [...container.querySelectorAll("svg")] as SVGSVGElement[];
    place(a as Element, 500, 40, 32, 32);
    place(b as Element, 600, 40, 32, 32);
    // One on the floor, outside any bottle, and one still in the page: not won.
    drop(a as SVGSVGElement, true);
    advance(6000);
    expect(looseCount()).toBe(1);
    resetPlay();

    // Both dropped straight into the first bottle: won.
    const drops = () => {
      const [spot] = bottleSpots() as { left: number; right: number }[];
      return ((spot?.left ?? 0) + (spot?.right ?? 0)) / 2 - 16;
    };
    place(a as Element, 40, 40, 32, 32);
    drop(a as SVGSVGElement, true);
    place(a as Element, drops(), 40, 32, 32);
    resetPlay();
    place(b as Element, drops(), 40, 32, 32);
    drop(a as SVGSVGElement, true);
    advance(5000);
    expect(looseCount()).toBe(1);
    drop(b as SVGSVGElement, true);
    advance(8000);
    expect(looseCount()).toBe(0);
    expect(document.querySelector('[data-testid="pill-layer"]')).toBeNull();
    expect(document.querySelector('[data-testid="pill-tidy"]')).toBeNull();
    // The pills went with the bottles: they are not put back in the page.
    expect((a as SVGSVGElement).style.visibility).toBe("hidden");
    expect(Number(localStorage.getItem(REST_KEY))).toBeGreaterThan(Date.now());
    expect(document.querySelector('[data-testid="pill-notice"]')).toBeNull();
  });

  it("a bottle full of pills resting on each other still counts as won", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { container } = render(
      <>
        <Capsule />
        <Tablet />
        <Caplet />
        <Tablet />
      </>,
    );
    const pills = [...container.querySelectorAll("svg")] as SVGSVGElement[];
    const size = (pill: SVGSVGElement) =>
      pill.dataset.pill === "round"
        ? [32, 32]
        : pill.getAttribute("viewBox") === "0 0 64 28"
          ? [64, 28]
          : [48, 24];
    // jsdom has no page column, so the first bottle stands at the left edge: its mouth is 14 to 86.
    for (const pill of pills) {
      const [w, h] = size(pill) as [number, number];
      place(pill, 50 - w / 2, 40, w, h);
    }
    pills.forEach((pill, i) => {
      drop(pill, pill.dataset.pill === "round");
      if (i < pills.length - 1) advance(2500);
    });
    advance(10000);
    expect(looseCount()).toBe(0);
    expect(document.querySelector('[data-testid="pill-layer"]')).toBeNull();
  });

  it("pills are solid: dropped on the same spot they stack instead of sinking into each other", () => {
    const { container } = render(
      <>
        <Tablet />
        <Tablet />
        <Tablet />
        <Capsule />
        <Capsule />
      </>,
    );
    const pills = [...container.querySelectorAll("svg")] as SVGSVGElement[];
    pills.forEach((pill, i) => {
      const round = pill.dataset.pill === "round";
      // All from the same place, one after another, falling fast from the top of the window.
      place(pill, 400, 20, round ? 32 : 64, round ? 32 : 28);
      drop(pill, round);
      advance(400 + i * 50);
    });
    advance(12000);
    const copies = [
      ...document.querySelectorAll('[data-testid="pill-layer"] > svg'),
    ] as HTMLElement[];
    const centre = (el: HTMLElement) => {
      const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform);
      const w = Number.parseFloat(el.style.width);
      const h = Number.parseFloat(el.style.height);
      return { x: Number(m?.[1]) + w / 2, y: Number(m?.[2]) + h / 2, r: Math.min(w, h) / 2 };
    };
    // No two centres closer than the two pills' half thicknesses: none lies inside another.
    for (let i = 0; i < copies.length; i++) {
      for (let j = i + 1; j < copies.length; j++) {
        const a = centre(copies[i] as HTMLElement);
        const b = centre(copies[j] as HTMLElement);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 2);
      }
    }
  });

  it("dropping the same pill twice does nothing more, and Tidy up puts every pill back", () => {
    const { container } = render(
      <>
        <Capsule />
        <Tablet />
      </>,
    );
    const [a, b] = [...container.querySelectorAll("svg")] as SVGSVGElement[];
    place(a as Element, 100, 40, 64, 28);
    place(b as Element, 200, 40, 32, 32);
    drop(a as SVGSVGElement, false);
    drop(a as SVGSVGElement, false);
    drop(b as SVGSVGElement, true);
    expect(looseCount()).toBe(2);
    (document.querySelector('[data-testid="pill-tidy"]') as HTMLButtonElement).click();
    expect(looseCount()).toBe(0);
    expect(document.querySelector('[data-testid="pill-layer"]')).toBeNull();
    expect((a as SVGSVGElement).style.visibility).toBe("");
    expect((b as SVGSVGElement).style.visibility).toBe("");
  });

  it("play ends after a while: the pills go back, she is told to do her work, and they stop responding", () => {
    vi.useFakeTimers();
    const { container } = render(
      <>
        <Capsule />
        <Tablet />
      </>,
    );
    const [a, b] = [...container.querySelectorAll("svg")] as SVGSVGElement[];
    place(a as Element, 100, 40, 64, 28);
    place(b as Element, 200, 40, 32, 32);
    drop(a as SVGSVGElement, false);
    vi.advanceTimersByTime(PLAY_MS - 1000);
    expect(looseCount()).toBe(1);
    expect(document.querySelector('[data-testid="pill-notice"]')).toBeNull();

    vi.advanceTimersByTime(1000);
    expect(looseCount()).toBe(0);
    expect((a as SVGSVGElement).style.visibility).toBe("");
    expect(document.querySelector('[data-testid="pill-notice"]')?.textContent).toBe(
      "Do your work.",
    );
    expect(Number(localStorage.getItem(REST_KEY))).toBeGreaterThan(Date.now());

    // During the rest a click on a pill does nothing at all.
    drop(b as SVGSVGElement, true);
    expect(looseCount()).toBe(0);
    expect((b as SVGSVGElement).style.visibility).toBe("");

    // After the rest they can be played with again.
    vi.advanceTimersByTime(REST_MS + 1000);
    drop(b as SVGSVGElement, true);
    expect(looseCount()).toBe(1);
  });

  it("a click does nothing for someone who asked for less motion", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container } = render(<Capsule />);
    const pill = container.querySelector("svg") as SVGSVGElement;
    place(pill, 300, 50, 64, 28);
    pill.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 50));
    expect(looseCount()).toBe(0);
    expect(pill.style.visibility).toBe("");
  });
});
