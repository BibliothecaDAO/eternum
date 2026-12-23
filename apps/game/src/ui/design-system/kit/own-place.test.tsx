// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { HudTableHead, HudTableRow } from "./hud-elements";

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);
afterEach(() => {
  act(() => root.render(null));
});

/** A HUD table of 87 rows of 40 px in a 400 px area under a 40 px head, the player 60th, scrolled to `scrollTop`. */
const hudTable = (scrollTop: number, { disabled = false } = {}) => {
  const open = vi.fn();
  act(() =>
    root.render(
      <div style={{ overflowY: "auto" }}>
        {Array.from({ length: 87 }, (_, index) => (
          <HudTableRow
            key={index}
            cols="1fr"
            label={`#${index + 1}`}
            own={index === 59}
            disabled={disabled}
            onClick={() => open(index + 1)}
          >
            {index + 1}
          </HudTableRow>
        ))}
      </div>,
    ),
  );
  const area = host.firstElementChild as HTMLElement;
  Object.defineProperties(area, {
    scrollTop: { configurable: true, value: scrollTop },
    clientHeight: { configurable: true, value: 400 },
  });
  area.scrollTo = vi.fn() as unknown as typeof area.scrollTo;
  area.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
  [...area.children].forEach((row, index) => {
    (row as HTMLElement).style.setProperty("--ui-table-head", "40px");
    Object.defineProperty(row, "offsetHeight", { configurable: true, value: 40 });
    row.getBoundingClientRect = () =>
      ({ top: index * 40 - scrollTop, bottom: (index + 1) * 40 - scrollTop }) as DOMRect;
  });
  return { area, open, own: area.querySelector<HTMLButtonElement>(".ui-table-row[data-own]")! };
};

/** Where the 60th row's place lands centred in what the head leaves of the area. */
const HUD_MIDDLE = { top: 59 * 40 - 40 - (400 - 40 - 40) / 2, behavior: "smooth" };

it("holds the player's row of a HUD table in sight too, and its press finds its place under the head before it opens", () => {
  const below = hudTable(0);
  expect([below.own.ariaLabel, below.own.getAttribute("aria-current")]).toEqual(["#60", "true"]);
  act(() => below.own.click());
  expect(below.area.scrollTo).toHaveBeenCalledWith(HUD_MIDDLE);
  expect(below.open).not.toHaveBeenCalled();
  // Scrolled past: the 60th place is above, waiting under the head.
  const above = hudTable(70 * 40);
  act(() => above.own.click());
  expect(above.area.scrollTo).toHaveBeenCalledWith(HUD_MIDDLE);
  // Its place in sight: the press is the row's own.
  const shown = hudTable(55 * 40);
  act(() => shown.own.click());
  expect(shown.area.scrollTo).not.toHaveBeenCalled();
  expect(shown.open).toHaveBeenCalledWith(60);
});

it("lets the player's row find its place when its own action leads nowhere, and does nothing in place", () => {
  const below = hudTable(0, { disabled: true });
  expect([below.own.disabled, below.own.getAttribute("aria-disabled")]).toEqual([false, "true"]);
  expect(below.area.querySelectorAll("button:disabled")).toHaveLength(86);
  act(() => below.own.click());
  expect(below.area.scrollTo).toHaveBeenCalledWith(HUD_MIDDLE);
  const shown = hudTable(55 * 40, { disabled: true });
  act(() => shown.own.click());
  expect(shown.area.scrollTo).not.toHaveBeenCalled();
  expect(shown.open).not.toHaveBeenCalled();
});

/**
 * First place on a HUD table: the head (40 px, sticky, as the stylesheet makes it) and then the player's row, in a 400
 * px area that holds them directly, as the standings' panel does, scrolled to `scrollTop`.
 */
const firstPlace = (scrollTop: number) => {
  const open = vi.fn();
  act(() =>
    root.render(
      <div style={{ overflowY: "auto" }}>
        <HudTableHead cols="1fr">
          <span>Player</span>
        </HudTableHead>
        {Array.from({ length: 40 }, (_, index) => (
          <HudTableRow key={index} cols="1fr" label={`#${index + 1}`} own={index === 0} onClick={() => open(index + 1)}>
            {index + 1}
          </HudTableRow>
        ))}
      </div>,
    ),
  );
  const area = host.firstElementChild as HTMLElement;
  Object.defineProperties(area, {
    scrollTop: { configurable: true, value: scrollTop },
    clientHeight: { configurable: true, value: 400 },
  });
  area.scrollTo = vi.fn() as unknown as typeof area.scrollTo;
  area.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
  // The head sticks at the area's top, drawn there however far the content scrolled; in the flow it still takes its
  // 40 px above the first row.
  const [head, ...rows] = [...area.children] as HTMLElement[];
  head!.getBoundingClientRect = () => ({ top: 0, bottom: 40 }) as DOMRect;
  rows.forEach((row, index) => {
    row.style.setProperty("--ui-table-head", "40px");
    Object.defineProperty(row, "offsetHeight", { configurable: true, value: 40 });
    // In the flow every row scrolls with the content; the player's row, sticky, waits under the head while scrolled
    // past, and is read where the flow puts it only unstuck.
    const flow = 40 + index * 40 - scrollTop;
    const stuck = index === 0 ? Math.max(40, flow) : flow;
    row.getBoundingClientRect = () => {
      const top = row.style.position === "static" ? flow : stuck;
      return { top, bottom: top + 40 } as DOMRect;
    };
  });
  return { area, open, own: rows[0] as HTMLButtonElement };
};

it("brings first place home when the player's row is pressed under the head, scrolled past it", () => {
  const past = firstPlace(1200);
  act(() => past.own.click());
  expect(past.area.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  expect(past.open).not.toHaveBeenCalled();
  // At home, first place shows under the head: the press is the row's own.
  const home = firstPlace(0);
  act(() => home.own.click());
  expect(home.area.scrollTo).not.toHaveBeenCalled();
  expect(home.open).toHaveBeenCalledWith(1);
});
