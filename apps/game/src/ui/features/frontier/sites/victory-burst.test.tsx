import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { formatShort, ResourcesIds } from "@bibliothecadao/types";
import { GameProvider } from "@/hooks/context/game-context";
import { FIGHT_RESULT } from "@/ui/design-system/kit/words";
import { showVictoryBurst, VictoryBurst } from "./victory-burst";
import type { SiteClear } from "./site-outcome";

const NOW = 1_000;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
  act(() => root.unmount());
  host.remove();
  setBlockTimestampSource(null);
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
const figures = () =>
  [...host.querySelectorAll(".victory-burst__figure")].map((figure) => [
    figure.getAttribute("data-tone"),
    figure.textContent,
  ]);

it("bursts Victory where the fight stood, as no panel and nothing a press can land on", () => {
  const shown = burst(clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 }, 0))!;
  expect(shown.querySelector(".victory-burst__word")?.textContent).toBe(FIGHT_RESULT.victory);
  expect([shown.style.left, shown.style.top]).toEqual([`${AT.x}px`, `${AT.y}px`]);
  expect(host.querySelector("button")).toBeNull();
  expect(figures()).toEqual([]);
});

it("keeps the whole burst on screen when the fight stands at the screen's edge", () => {
  act(() => showVictoryBurst(clearOf(null, 0), { x: window.innerWidth + 40, y: 10 }));
  const shown = host.querySelector<HTMLElement>("[data-victory-burst]")!;
  expect([shown.style.left, shown.style.top]).toEqual([`${window.innerWidth - 150}px`, "150px"]);
});

it("rises the troops the fight cost in red beside it", () => {
  burst(clearOf(null, 180));
  expect(figures()).toEqual([["bad", formatShort(-180, { signed: true })]]);
});

it("goes by itself", () => {
  vi.useFakeTimers();
  burst(clearOf(null, 0));
  act(() => vi.advanceTimersByTime(2_000));
  expect(host.querySelector("[data-victory-burst]")).toBeNull();
  vi.useRealTimers();
});

it("ends at a tap anywhere, so what waits on it comes at once", () => {
  burst(clearOf(null, 0));
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(host.querySelector("[data-victory-burst]")).toBeNull();
});
