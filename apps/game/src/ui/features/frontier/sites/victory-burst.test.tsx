import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { formatGain, resourceName, ResourcesIds, sharedWords } from "@bibliothecadao/types";
import { useFightHoldStore } from "@/three/combat/fight-hold";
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
const LIFT = 45;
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
const shownWord = () => document.querySelector<HTMLElement>("[data-victory-word]");
const burst = (clear: SiteClear, units: Parameters<typeof showVictoryBurst>[2] = [], isFirst = true) => {
  act(() => showVictoryBurst(clear, AT, units, isFirst));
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
it("writes Victory in the middle of the page and the reward over the fallen, and takes no press", () => {
  const shown = burst(clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 }))!;
  expect(shownWord()!.textContent).toBe(words.fightResult.victory);
  expect(blockRect(shownWord()!).centre).toBeCloseTo(512);
  expect(shown.textContent).toBe(`${formatGain(1_200)}${resourceName(ResourcesIds.Wood, false, 1_200)}`);
  expect(blockRect(shown).centre).toBeCloseTo(AT.x);
  expect(blockRect(shown).bottom).toBeCloseTo(AT.y - LIFT);
  expect(blockRect(shownWord()!).bottom).toBeLessThanOrEqual(blockRect(shown).top);
  expect(document.querySelector("button")).toBeNull();
});

it("tells the map a victory stands for a first win alone, until it ends", () => {
  vi.useFakeTimers();
  const isTold = () => useFightHoldStore.getState().isVictoryTold;
  burst(clearOf(null), [], false);
  expect(isTold()).toBe(false);
  burst(clearOf(null));
  expect(isTold()).toBe(true);
  act(() => vi.advanceTimersByTime(2_000));
  expect(isTold()).toBe(false);
  vi.useRealTimers();
});

it("tells a later win by its reward alone, beside the reward of the win before it", () => {
  vi.useFakeTimers();
  const rewards = [1_200, 700].map((amount) => ({ resourceId: ResourcesIds.Wood, amount }));
  act(() => rewards.forEach((reward, index) => showVictoryBurst({ ...clearOf(reward), siteId: index }, AT, [], false)));
  expect([...document.querySelectorAll("[data-victory-burst]")].map(({ textContent }) => textContent)).toEqual(
    rewards.map(({ amount }) => `${formatGain(amount)}${resourceName(ResourcesIds.Wood, false, amount)}`),
  );
  expect(shownWord()).toBeNull();
  act(() => vi.advanceTimersByTime(2_000));
  expect(shownBurst()).toBeNull();
  vi.useRealTimers();
});

it.each([
  ["left", 5],
  ["right", 355],
])("keeps the reward's margin from a phone's %s edge", (_, x) => {
  act(() => onPage(360, 740));
  act(() => showVictoryBurst(clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 }), { x, y: AT.y }, []));
  const { left, right } = blockRect(shownBurst()!, gameLayers.scale);
  expect(left).toBeGreaterThanOrEqual(8);
  expect(right).toBeLessThanOrEqual(352);
});

describe("beside the units on the map", () => {
  const WOOD = clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 });
  const wordOver = (units: Parameters<typeof showVictoryBurst>[2]) => {
    burst(WOOD, units);
    return blockRect(shownWord()!);
  };
  const unitAt = (x: number, y: number) => ({ x, y, width: 50, height: 100 });

  it("raises the word over each unit it would meet on its way up", () => {
    const usual = wordOver([]);
    const near = unitAt(usual.centre - 60, usual.top + 10);
    const far = unitAt(usual.centre + 20, near.y - 40);
    expect(wordOver([near]).bottom).toBeCloseTo(near.y);
    expect(wordOver([far, near]).bottom).toBeCloseTo(far.y);
  });

  it("stays where it was beside a unit it does not cross", () => {
    const usual = wordOver([]);
    expect(wordOver([unitAt(usual.right + 5, usual.top)])).toEqual(usual);
  });

  const isClearOf = (
    word: ReturnType<typeof blockRect>,
    other: { x: number; y: number; width: number; height: number },
  ) =>
    word.right <= other.x ||
    other.x + other.width <= word.left ||
    word.bottom <= other.y ||
    other.y + other.height <= word.top;

  it.each([
    ["a reward", WOOD],
    ["no reward", clearOf(null)],
  ])("stands the word in the free middle below, where no room is left above, with %s", (_, clear) => {
    const area = areaOf(burst(clear)!);
    const wall = { x: 487, y: area.top, width: 50, height: AT.y - area.top };
    const shown = burst(clear, [wall])!;
    const word = blockRect(shownWord() ?? shown);
    expect((shownWord() ?? shown).textContent).toBe(words.fightResult.victory);
    expect(word.centre).toBeCloseTo(512);
    expect(word.top).toBeCloseTo(AT.y);
    expect(word.bottom).toBeLessThanOrEqual(area.bottom);
    expect(isClearOf(word, wall)).toBe(true);
  });
});

it("writes the Fragments the Veil's boss leaves, which no reward row names", () => {
  const boss = readVeilBossStanding(game.store, readFrontierRealm(game.store, game.player)!, game.startsAt)!;
  const { fragments } = boss.now;
  const shown = burst({ siteId: Number(boss.siteId), kind: "VeilBoss", reward: null })!;
  expect(fragments).toBeGreaterThan(0);
  expect(shown.textContent).toBe(`${formatGain(fragments)}${sharedWords.fragments.other}`);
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
