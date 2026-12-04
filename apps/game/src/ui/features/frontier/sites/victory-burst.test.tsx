import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { formatShort, ResourcesIds } from "@bibliothecadao/types";
import { GameProvider } from "@/hooks/context/game-context";
import { FIGHT_RESULT } from "@/ui/design-system/kit/words";
import { HUD_FOOT_MARK, HUD_TOP_MARK } from "@/three/utils/labels/hud-clearance";
import { HudPopoverRoot } from "../hud/hud-popover";
import { showVictoryBurst, VictoryBurst } from "./victory-burst";
import type { SiteClear } from "./site-outcome";

const NOW = 1_000;
const BLOCK = { width: 138, height: 70 };
const LIFT = 150;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(BLOCK.width);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(BLOCK.height);
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  setBlockTimestampSource(() => NOW);
  vi.spyOn(configManager, "getTick").mockReturnValue(60);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider value={{ store: { get: () => undefined } } as never} account={{} as never}>
        <VictoryBurst />
      </GameProvider>,
    ),
  );
});
afterEach(() => {
  act(() => window.dispatchEvent(new Event("pointerdown")));
  act(() => root.unmount());
  document.body.replaceChildren();
  setBlockTimestampSource(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SITE = 7;
const AT = { x: 320, y: 410 };
const clearOf = (reward: SiteClear["reward"], troopsLost: number): SiteClear => ({
  siteId: SITE,
  kind: "Camp",
  reward,
  troopsLost,
});
const burst = (clear: SiteClear) => {
  act(() => showVictoryBurst(clear, AT));
  return host.querySelector<HTMLElement>("[data-victory-burst]");
};
const areaOf = (shown: HTMLElement) => {
  const { left, top, width, height } = shown.parentElement!.style;
  return {
    left: parseFloat(left),
    top: parseFloat(top),
    right: parseFloat(left) + parseFloat(width),
    bottom: parseFloat(top) + parseFloat(height),
  };
};
const blockRect = (shown: HTMLElement, scale = 1) => {
  const left = areaOf(shown).left + parseFloat(shown.style.left);
  const top = areaOf(shown).top + parseFloat(shown.style.top);
  return {
    centre: (left + BLOCK.width / 2) * scale,
    left: left * scale,
    right: (left + BLOCK.width) * scale,
    top: top * scale,
    bottom: (top + BLOCK.height) * scale,
  };
};
const hudEdge = (mark: Record<string, string>, rect: () => Partial<DOMRect>) => {
  const edge = document.createElement("div");
  Object.entries(mark).forEach(([name, value]) => edge.setAttribute(name, value));
  edge.getBoundingClientRect = () => rect() as DOMRect;
  document.body.append(edge);
  return edge;
};
const NO_NOTICE_BOTTOM = 60;
const NOTICE_BOTTOM = 182;
const FOOT_TOP = 436;
const onPhone = ({ top = NO_NOTICE_BOTTOM, foot = FOOT_TOP }) => {
  const edges = { top, foot };
  vi.stubGlobal("innerWidth", 384);
  vi.stubGlobal("innerHeight", 653);
  return {
    edges,
    topBand: hudEdge(HUD_TOP_MARK, () => ({ left: 8, right: 376, top: 8, bottom: edges.top })),
    footBand: hudEdge(HUD_FOOT_MARK, () => ({ left: 8, right: 376, top: edges.foot, bottom: 645 })),
  };
};
const watchResizes = () => {
  const watched = new Map<Element, () => void>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly changed: () => void) {}
      observe(edge: Element) {
        watched.set(edge, this.changed);
      }
      disconnect() {}
    },
  );
  return (edge: Element) => act(() => watched.get(edge)?.());
};
const PHONE_FIGHT = { x: 189, y: 303 };
const burstOnPhone = () => {
  act(() => showVictoryBurst(clearOf(null, 4), PHONE_FIGHT));
  return host.querySelector<HTMLElement>("[data-victory-burst]")!;
};
const figures = () =>
  [...host.querySelectorAll(".victory-burst__figure")].map((figure) => [
    figure.getAttribute("data-tone"),
    figure.textContent,
  ]);

it("bursts Victory where the fight stood, as no panel and nothing a press can land on", () => {
  const shown = burst(clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 }, 0))!;
  expect(shown.querySelector(".victory-burst__word")?.textContent).toBe(FIGHT_RESULT.victory);
  expect([blockRect(shown).centre, blockRect(shown).bottom]).toEqual([AT.x, AT.y - LIFT]);
  expect(host.querySelector("button")).toBeNull();
  expect(figures()).toEqual([]);
});

it("stands over the fight under the desktop HUD's scale, which shrinks every place set inside it", () => {
  act(() =>
    root.render(
      <GameProvider value={{ store: { get: () => undefined } } as never} account={{} as never}>
        <HudPopoverRoot.Provider value={{ node: null, scale: 0.8 }}>
          <VictoryBurst />
        </HudPopoverRoot.Provider>
      </GameProvider>,
    ),
  );
  const shown = burst(clearOf(null, 0))!;
  expect([blockRect(shown, 0.8).centre, blockRect(shown, 0.8).bottom]).toEqual([AT.x, AT.y - LIFT * 0.8]);
});

it("keeps the whole burst on screen when the fight stands at the screen's edge", () => {
  act(() => showVictoryBurst(clearOf(null, 0), { x: window.innerWidth + 40, y: 10 }));
  const shown = host.querySelector<HTMLElement>("[data-victory-burst]")!;
  expect([blockRect(shown).right, blockRect(shown).top]).toEqual([window.innerWidth, 0]);
});

it("stands under an open notice on a phone, drawn whole between it and the fight", () => {
  onPhone({ top: NOTICE_BOTTOM });
  expect(blockRect(burstOnPhone())).toMatchObject({ centre: PHONE_FIGHT.x, top: 182, bottom: 252 });
});

it("draws nothing over the notice: the ring and the entrance are cut at the open map's edges", () => {
  onPhone({ top: NOTICE_BOTTOM });
  const shown = burstOnPhone();
  expect(areaOf(shown)).toEqual({ left: 0, top: NOTICE_BOTTOM, right: 384, bottom: FOOT_TOP });
  expect(shown.querySelector(".victory-burst__ring")?.closest(".victory-burst-area")).toBe(shown.parentElement);
  const sheet = document.createElement("style");
  sheet.textContent = readFileSync(join(__dirname, "victory-burst.css"), "utf8");
  document.body.append(sheet);
  expect(getComputedStyle(shown.parentElement!).overflow).toBe("hidden");
});

it("stands its lift over the fight on a phone with no notice open", () => {
  onPhone({});
  expect(blockRect(burstOnPhone())).toMatchObject({ centre: PHONE_FIGHT.x, top: 83, bottom: 153 });
});

it("moves out from under a notice that opens while it plays", () => {
  const resize = watchResizes();
  const { edges, topBand } = onPhone({});
  const shown = burstOnPhone();
  edges.top = NOTICE_BOTTOM;
  resize(topBand);
  expect(blockRect(shown).top).toBe(NOTICE_BOTTOM);
});

it("rises off a foot that grows while it plays", () => {
  const resize = watchResizes();
  const { edges, footBand } = onPhone({});
  const shown = burstOnPhone();
  edges.foot = 140;
  resize(footBand);
  expect(blockRect(shown)).toMatchObject({ top: 70, bottom: 140 });
});

it("rises the troops the fight cost in red beside it", () => {
  burst(clearOf(null, 180));
  expect(figures()).toEqual([["bad", formatShort(-180, { signed: true })]]);
});

it("goes by itself", () => {
  vi.useFakeTimers();
  burst(clearOf(null, 0));
  expect(host.querySelector("[data-victory-burst]")).not.toBeNull();
  act(() => vi.advanceTimersByTime(2_000));
  expect(host.querySelector("[data-victory-burst]")).toBeNull();
  vi.useRealTimers();
});

it("ends at a tap anywhere, so what waits on it comes at once", () => {
  burst(clearOf(null, 0));
  expect(host.querySelector("[data-victory-burst]")).not.toBeNull();
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(host.querySelector("[data-victory-burst]")).toBeNull();
});
