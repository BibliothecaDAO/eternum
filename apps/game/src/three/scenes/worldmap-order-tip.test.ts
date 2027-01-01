import { gameLayers } from "@/three/game-ui/game-layers";
import { openMatchPage } from "@/testing/match-page";
import { orderTip } from "@/ui/features/frontier/hud/order-tip";
import { mapLabelDrawing } from "@/ui/features/world/map-labels/map-label-drawing";
import { shortfallLine, staminaShortfall } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { followFrameRoom } from "@/ui/features/frontier/frame/frame-room";
import { type ActionPath, ActionType, type OrderRefusal } from "@bibliothecadao/eternum";
import type { AmbushRisk } from "@bibliothecadao/eternum/expeditions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PointerOrderTip } from "./worldmap-order-tip";

const NOTHING = {
  path: undefined as ActionPath[] | undefined,
  refusal: undefined as OrderRefusal | undefined,
  ambush: undefined as AmbushRisk | undefined,
  at: { x: 200, y: 200 } as { x: number; y: number } | null,
};
const tile = { ...NOTHING };

let page: ReturnType<typeof openMatchPage>;
let pointer: PointerOrderTip;
let touch = false;
let room: { x: number; y: number } | null = null;

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("coarse") ? touch : true,
    media: query,
  })) as typeof window.matchMedia;
  window.innerHeight = 900;
  page = openMatchPage(1440);
  const drawing = mapLabelDrawing("frontier");
  pointer = new PointerOrderTip(
    drawing.style,
    () => {
      const tip = orderTip({
        path: tile.path,
        exploreStamina: 21,
        food: { wheat: 0, fish: 0 },
        explored: true,
        refusal: tile.refusal,
        ambush: tile.ambush,
        short: { held: 9, wait: undefined },
        byRealm: false,
      });
      room = tip ? tile.at : room;
      return tip && tile.at && { face: drawing.orderLine(tip), at: tile.at };
    },
    () => {
      room = null;
    },
    (_, line) => {
      room = tile.at;
      return tile.at && { face: drawing.orderLine({ line, cost: null }), at: tile.at };
    },
  );
});

afterEach(() => {
  const kept = room;
  const drawn = shownAt();
  pointer.dispose();
  page.close();
  Object.assign(tile, NOTHING);
  touch = false;
  room = null;
  expect(kept).toEqual(drawn);
});

const shown = () => page.page.querySelector<HTMLElement>("[data-order-line]");
const shownAt = () => {
  const line = shown();
  const onPage = (length: string) => Math.round(parseFloat(length) * gameLayers.scale);
  return line && { x: onPage(line.style.left), y: onPage(line.style.top) };
};
const shownLine = (): string | null => {
  const line = shown();
  return line && [...line.querySelectorAll("span")].map((said) => said.textContent).join(" / ");
};

const step = (actionType: ActionType, staminaCost?: number): ActionPath[] => [
  { hex: { col: 0, row: 0 }, actionType: ActionType.Move },
  { hex: { col: 1, row: 0 }, actionType, staminaCost },
];
const move = (staminaCost: number): ActionPath[] => step(ActionType.Move, staminaCost);

describe("the line under a still pointer", () => {
  it("names the new reason when the reason changes under it", () => {
    tile.refusal = { reason: "stamina", need: 21 };
    pointer.point({ col: 1, row: 0 });
    expect(shownLine()).toBe(staminaShortfall(9, 21));

    tile.refusal = { reason: "food", of: "wheat", need: 40 };
    pointer.refresh();
    expect(shownLine()).toBe(shortfallLine({ kind: "short", of: "wheat", held: 9, need: 40 }));
  });

  it("names the order once the rules give one, and goes when they take it away with nothing to say", () => {
    tile.refusal = { reason: "stamina", need: 2 };
    pointer.point({ col: 1, row: 0 });

    Object.assign(tile, { refusal: undefined, path: move(2) });
    pointer.refresh();
    expect(shownLine()).toBe("Move / 2 stamina");

    tile.path = undefined;
    pointer.refresh();
    expect(shownLine()).toBeNull();
  });

  it("follows its tile across the screen as the camera moves", () => {
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    expect(shownAt()).toEqual({ x: 200, y: 200 });

    tile.at = { x: 400, y: 300 };
    pointer.refresh();
    expect(shownAt()).toEqual({ x: 400, y: 300 });
  });

  it("stays away once a click takes the tile, while the pointer rests on it, until the pointer leaves it", () => {
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    pointer.take();
    expect(shownLine()).toBeNull();

    tile.path = move(3);
    pointer.refresh();
    expect(shownLine()).toBeNull();

    pointer.point({ col: 1, row: 0 });
    expect(shownLine()).toBeNull();

    pointer.point({ col: 2, row: 0 });
    pointer.point({ col: 1, row: 0 });
    expect(shownLine()).toBe("Move / 3 stamina");
  });

  it("says a refused order at the tile it was sent to, following the tile as the camera moves, until the pointer leaves it", () => {
    const refused = "Another action from this account was sent first, perhaps from another tab. Try again.";
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    pointer.take();
    pointer.sayRefusal({ col: 1, row: 0 }, () => refused);
    expect([shownLine(), shownAt()]).toEqual([refused, { x: 200, y: 200 }]);

    tile.at = { x: 400, y: 300 };
    pointer.refresh();
    expect([shownLine(), shownAt()]).toEqual([refused, { x: 400, y: 300 }]);

    tile.at = null;
    pointer.refresh();
    expect(shownLine()).toBeNull();
    tile.at = { x: 120, y: 80 };
    pointer.refresh();
    expect([shownLine(), shownAt()]).toEqual([refused, { x: 120, y: 80 }]);

    pointer.point({ col: 1, row: 0 });
    expect(shownLine()).toBe(refused);

    pointer.point({ col: 2, row: 0 });
    expect(shownLine()).toBe("Move / 2 stamina");
  });

  it("takes the earlier refusal away for good when a new click takes the same tile", () => {
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    pointer.take();
    pointer.sayRefusal({ col: 1, row: 0 }, () => "movement tile occupied");
    expect(shownLine()).toBe("movement tile occupied");

    pointer.take();
    expect(shownLine()).toBeNull();
    pointer.point({ col: 1, row: 0 });
    tile.at = { x: 400, y: 300 };
    pointer.refresh();
    expect(shownLine()).toBeNull();

    pointer.sayRefusal({ col: 1, row: 0 }, () => words.attackRefusal["insufficient-stamina"]);
    expect([shownLine(), shownAt()]).toEqual([words.attackRefusal["insufficient-stamina"], { x: 400, y: 300 }]);
  });

  it("says nothing after the pointer leaves the map, whatever changes", () => {
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    pointer.point(null);
    pointer.refresh();
    expect(shownLine()).toBeNull();
  });

  it("warns of the foes that may attack first before a step that explores, and leaves the press to the map", () => {
    Object.assign(tile, { path: step(ActionType.Explore), ambush: { low: 360, high: 440, wipe: "none" } });
    pointer.point({ col: 1, row: 0 });
    expect(shownLine()).toContain(words.explore);
    expect(shownLine()).toContain(words.ambush({ low: 360, high: 440, wipe: "none" }));
    expect(shown()!.style.pointerEvents).toBe("none");

    tile.path = move(2);
    pointer.refresh();
    expect(shownLine()).toBe("Move / 2 stamina");
  });

  it("stays away from a touch screen until a finger holds the tile", () => {
    touch = true;
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    expect(shownLine()).toBeNull();
    pointer.hold({ col: 1, row: 0 });
    expect(shownLine()).toBe("Move / 2 stamina");
  });

  it("says a refusal on a touch screen too, at the tile a finger tapped, until the next press drops it", () => {
    touch = true;
    tile.path = move(2);
    pointer.sayRefusal({ col: 1, row: 0 }, () => words.orderRefusal["too-far"]);
    expect(shownLine()).toBe(words.orderRefusal["too-far"]);
    pointer.dropRefusal();
    pointer.refresh();
    expect(shownLine()).toBeNull();
  });

  it("lets a refusal go once the selection it was said for has changed, on a touch screen as under a pointer", () => {
    for (touch of [true, false]) {
      let selected = "first";
      pointer.sayRefusal({ col: 1, row: 0 }, () => (selected === "first" ? words.orderNotSent : null));
      pointer.refresh();
      expect(shownLine()).toBe(words.orderNotSent);
      selected = "second";
      pointer.refresh();
      expect(shownLine()).toBeNull();
      selected = "first";
      pointer.refresh();
      expect(shownLine()).toBeNull();
    }
  });

  it("reads its reason again as the reason changes, and goes for good once the rules refuse no more", () => {
    let held: number | null = 13;
    pointer.sayRefusal({ col: 1, row: 0 }, () => (held === null ? null : staminaShortfall(held, 20)));
    expect(shownLine()).toBe(staminaShortfall(13, 20));
    held = 17;
    pointer.refresh();
    expect(shownLine()).toBe(staminaShortfall(17, 20));
    held = null;
    pointer.refresh();
    expect(shownLine()).toBeNull();
  });

  it("moves the refusal up when a taller panel takes the place of the one it was said over", () => {
    let resized = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(tell: () => void) {
          resized = tell;
        }
        observe() {}
        disconnect() {}
      },
    );
    const surface = document.createElement("div");
    const foot = surface.appendChild(document.createElement("div"));
    foot.setAttribute("data-hud-foot", "");
    const { frameShown, stop } = followFrameRoom(surface);
    frameShown();
    touch = true;
    tile.at = { x: 200, y: 516 };
    pointer.sayRefusal({ col: 1, row: 0 }, () => words.orderRefusal["too-far"]);
    expect(shownAt()).toEqual({ x: 200, y: 516 });

    tile.at = { x: 200, y: 480 };
    foot.getBoundingClientRect = () => ({ height: 180 }) as DOMRect;
    resized();

    expect(shownLine()).toBe(words.orderRefusal["too-far"]);
    expect(shownAt()).toEqual({ x: 200, y: 480 });
    stop();
    vi.unstubAllGlobals();
  });

  it("leaves the line under the pointer as it is when a refusal no longer matters as it comes", () => {
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    pointer.sayRefusal({ col: 5, row: 5 }, () => null);
    expect(shownLine()).toBe("Move / 2 stamina");
    tile.path = move(3);
    pointer.refresh();
    expect(shownLine()).toBe("Move / 3 stamina");
  });

  it("keeps no room on a touch screen for a line it does not draw, and gives a held line's room back", () => {
    touch = true;
    tile.path = move(2);
    pointer.point({ col: 1, row: 0 });
    pointer.refresh();
    expect(room).toBeNull();
    pointer.hold({ col: 1, row: 0 });
    expect(room).toEqual({ x: 200, y: 200 });
    pointer.point({ col: 2, row: 0 });
    expect(room).toBeNull();
  });
});
