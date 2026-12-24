import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { formatGain, resourceName, ResourcesIds, sharedWords } from "@bibliothecadao/types";
import { gameLayers } from "@/three/game-ui/game-layers";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { veilBossScenario } from "@/lab/game/supply-post-scenario";
import { words } from "@/ui/design-system/kit/words";
import { readFrontierRealm } from "../frontier-home";
import { showVictoryBurst, VictoryBurst } from "./victory-burst";
import { readVeilBossStanding } from "@bibliothecadao/eternum/game-client";
import type { SiteClear } from "./site-outcome";

const NOW = 1_000;
const LIFT = 150;
let host: HTMLDivElement;
let root: Root;
let game: ReturnType<typeof veilBossScenario>;
beforeEach(() => {
  standGameInterfaceInTestPage();
  onPage(1024, 768);
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  setBlockTimestampSource(() => NOW);
  vi.spyOn(configManager, "getTick").mockReturnValue(60);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  game = veilBossScenario();
  useAccountStore.setState({ account: { address: game.player } as never });
  act(() => useBlockTimestampStore.setState({ currentBlockTimestamp: game.startsAt }));
  act(() =>
    root.render(
      <GameProvider value={{ store: game.store } as never} account={{} as never}>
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
const clearOf = (reward: SiteClear["reward"]): SiteClear => ({
  siteId: SITE,
  kind: "Camp",
  reward,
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
it("bursts Victory where the fight stood, as no panel and nothing a press can land on", () => {
  const shown = burst(clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 }))!;
  expect(shown.textContent).toBe(
    `${words.fightResult.victory}${formatGain(1_200)}${resourceName(ResourcesIds.Wood, false, 1_200)}`,
  );
  expect(blockRect(shown).centre).toBeCloseTo(AT.x);
  expect(blockRect(shown).bottom).toBeCloseTo(AT.y - LIFT);
  expect(document.querySelector("button")).toBeNull();
});

it("writes the Fragments the Veil's boss leaves, which no reward row names", () => {
  const boss = readVeilBossStanding(game.store, readFrontierRealm(game.store, game.player)!, game.startsAt)!;
  const { fragments } = boss.now;
  const shown = burst({ siteId: Number(boss.siteId), kind: "VeilBoss", reward: null })!;
  expect(fragments).toBeGreaterThan(0);
  expect(shown.textContent).toBe(`${words.fightResult.victory}${formatGain(fragments)}${sharedWords.fragments.other}`);
});

it("goes by itself", () => {
  vi.useFakeTimers();
  burst(clearOf(null));
  expect(shownBurst()).not.toBeNull();
  act(() => vi.advanceTimersByTime(2_000));
  expect(shownBurst()).toBeNull();
  vi.useRealTimers();
});

it("ends at a tap anywhere, so what waits on it comes at once", () => {
  burst(clearOf(null));
  expect(shownBurst()).not.toBeNull();
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(shownBurst()).toBeNull();
});
