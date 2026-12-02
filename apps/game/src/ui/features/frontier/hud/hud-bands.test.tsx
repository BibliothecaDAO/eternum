import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HudBands } from "./hud-bands";

let host: HTMLDivElement;
let root: Root;

/** A phone held upright, or sideways (the sideways query matches). */
const holdPhone = (sideways: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: sideways && query.includes("orientation: landscape"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const draw = (page?: boolean) =>
  act(() =>
    root.render(
      <HudBands
        strip={<i data-part="strip" />}
        page={page ? <i data-part="page" /> : undefined}
        action={<i data-part="action" />}
        dock={<i data-part="dock" />}
        nav={<i data-part="nav" />}
      />,
    ),
  );

it("tells a sheet where the strip ends, as it tells it where the place bar starts, so the map keeps its least share", () => {
  holdPhone(false);
  vi.stubGlobal("innerHeight", 640);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.hasAttribute("data-hud-top")) return new DOMRect(0, 8, 360, 52);
    if (this.firstElementChild?.hasAttribute("data-keyboard-hides") && !this.hasAttribute("data-hud-top"))
      return new DOMRect(0, 568, 360, 64);
    return new DOMRect(0, 0, 360, 0);
  });
  draw(true);
  const bands = host.querySelector<HTMLElement>('[aria-label="Frontier HUD"]')!;
  // The strip's bottom (8 + 52) and the bands' gap; the place bar's top from the screen's foot (640 - 568) and the gap.
  expect(bands.style.getPropertyValue("--hud-phone-top")).toBe("66px");
  expect(bands.style.getPropertyValue("--hud-phone-foot")).toBe("78px");
  vi.restoreAllMocks();
});
