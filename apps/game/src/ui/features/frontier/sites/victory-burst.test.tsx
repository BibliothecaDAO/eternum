import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { formatShort, ResourcesIds } from "@bibliothecadao/types";
import { gameLayers } from "@/three/game-ui/game-layers";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { GameProvider } from "@/hooks/context/game-context";
import { words } from "@/ui/design-system/kit/words";
import { HUD_FOOT_MARK, HUD_TOP_MARK } from "@/three/utils/labels/hud-clearance";
import { showVictoryBurst, VictoryBurst } from "./victory-burst";
import type { SiteClear } from "./site-outcome";

const NOW = 1_000;
const LIFT = 150;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  standGameInterfaceInTestPage();
  onPage(1024, 768);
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
const shownBurst = () => document.querySelector<HTMLElement>("[data-victory-burst]");
const burst = (clear: SiteClear) => {
  act(() => showVictoryBurst(clear, AT));
  return shownBurst();
};
const boxOf = (element: HTMLElement) => {
  const [left, top, width, height] = (["left", "top", "width", "height"] as const).map((side) =>
    parseFloat(element.style[side]),
  );
  return { left: left!, top: top!, right: left! + width!, bottom: top! + height! };
};
const areaOf = (shown: HTMLElement) => boxOf(shown.parentElement!);
const blockRect = (shown: HTMLElement, scale = 1) => {
  const area = areaOf(shown);
  const block = boxOf(shown);
  const [left, right] = [area.left + block.left, area.left + block.right];
  return {
    centre: ((left + right) / 2) * scale,
    left: left * scale,
    right: right * scale,
    top: (area.top + block.top) * scale,
    bottom: (area.top + block.bottom) * scale,
  };
};
const onPage = (width: number, height: number) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  gameLayers.resize({ width, height });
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
  onPage(384, 653);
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
  return shownBurst()!;
};
it("bursts Victory where the fight stood, as no panel and nothing a press can land on", () => {
  const shown = burst(clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 }, 0))!;
  expect(shown.textContent).toBe(words.fightResult.victory);
  expect(blockRect(shown).centre).toBeCloseTo(AT.x);
  expect(blockRect(shown).bottom).toBeCloseTo(AT.y - LIFT);
  expect(document.querySelector("button")).toBeNull();
});

it("stands over the fight under the desktop interface's scale", () => {
  vi.spyOn(gameLayers, "scale", "get").mockReturnValue(0.8);
  const shown = burst(clearOf(null, 0))!;
  expect(blockRect(shown, 0.8).centre).toBeCloseTo(AT.x);
  expect(blockRect(shown, 0.8).bottom).toBeCloseTo(AT.y - LIFT * 0.8);
});

it("keeps the whole burst on screen when the fight stands at the screen's edge", () => {
  act(() => showVictoryBurst(clearOf(null, 0), { x: window.innerWidth + 40, y: 10 }));
  const shown = shownBurst()!;
  expect([blockRect(shown).right, blockRect(shown).top]).toEqual([window.innerWidth, 0]);
});

it("stands under an open notice on a phone, drawn whole between it and the fight", () => {
  onPhone({ top: NOTICE_BOTTOM });
  expect(blockRect(burstOnPhone())).toMatchObject({ centre: PHONE_FIGHT.x, top: NOTICE_BOTTOM });
});

it("stands in an area that is the open map's, where its ring and entrance are cut", () => {
  onPhone({ top: NOTICE_BOTTOM });
  const shown = burstOnPhone();
  expect(areaOf(shown)).toEqual({ left: 0, top: NOTICE_BOTTOM, right: 384, bottom: FOOT_TOP });
});

it("stands its lift over the fight on a phone with no notice open", () => {
  onPhone({});
  expect(blockRect(burstOnPhone())).toMatchObject({ centre: PHONE_FIGHT.x, bottom: PHONE_FIGHT.y - LIFT });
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
  expect(blockRect(shown)).toMatchObject({ bottom: 140 });
});

it("rises the troops the fight cost in red beside it", () => {
  const shown = burst(clearOf(null, 180))!;
  expect(shown.textContent).toContain(formatShort(-180, { signed: true }));
});

it("goes by itself", () => {
  vi.useFakeTimers();
  burst(clearOf(null, 0));
  expect(shownBurst()).not.toBeNull();
  act(() => vi.advanceTimersByTime(2_000));
  expect(shownBurst()).toBeNull();
  vi.useRealTimers();
});

it("ends at a tap anywhere, so what waits on it comes at once", () => {
  burst(clearOf(null, 0));
  expect(shownBurst()).not.toBeNull();
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(shownBurst()).toBeNull();
});
