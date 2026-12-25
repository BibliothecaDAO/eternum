import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
const burst = (clear: SiteClear, armies: Parameters<typeof showVictoryBurst>[2] = []) => {
  act(() => showVictoryBurst(clear, AT, armies));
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

it.each([
  ["left", 5],
  ["right", 355],
])("keeps the margin the map's words keep from a phone's %s edge", (_, x) => {
  act(() => onPage(360, 740));
  act(() => showVictoryBurst(clearOf(null), { x, y: AT.y }, []));
  const { left, right } = blockRect(shownBurst()!, gameLayers.scale);
  expect(left).toBeGreaterThanOrEqual(8);
  expect(right).toBeLessThanOrEqual(352);
});

describe("beside the army that won", () => {
  const WOOD = clearOf({ resourceId: ResourcesIds.Wood, amount: 1_200 });
  const placed = (clear: SiteClear, armies: Parameters<typeof showVictoryBurst>[2]) => blockRect(burst(clear, armies)!);
  const armyAt = (x: number, y: number) => ({ x, y, width: 50, height: 100 });

  it.each([
    ["a reward under it", WOOD],
    ["nothing under it", clearOf(null)],
  ])("raises the word over the army's number and its loss, with %s", (_, clear) => {
    const usual = placed(clear, []);
    const army = armyAt(AT.x - 60, usual.top + 10);
    const word = blockRect(burst(clearOf(null))!);
    const raised = placed(clear, [army]);
    expect(raised.top).toBeCloseTo(army.y - (word.bottom - word.top));
    expect(raised.centre).toBeCloseTo(usual.centre);
  });

  it("raises it over a second army it would meet on its way up", () => {
    const usual = placed(WOOD, []);
    const near = armyAt(AT.x - 60, usual.top + 10);
    const far = armyAt(AT.x + 20, near.y - 40);
    expect(placed(WOOD, [far, near]).top).toBeCloseTo(placed(WOOD, [far]).top);
  });

  it("stays where it was beside an army it does not cross", () => {
    const usual = placed(WOOD, []);
    expect(placed(WOOD, [armyAt(usual.right + 5, usual.top)])).toEqual(usual);
    expect(placed(WOOD, [armyAt(AT.x, usual.bottom + 5)])).toEqual(usual);
  });

  it("leaves the word out where no room is left over the army, the reward still over the fallen", () => {
    const army = { x: AT.x, y: 10, width: 50, height: placed(WOOD, []).top };
    const shown = burst(WOOD, [army])!;
    expect(shown.textContent).toBe(`${formatGain(1_200)}${resourceName(ResourcesIds.Wood, false, 1_200)}`);
    expect(blockRect(shown).bottom).toBeCloseTo(AT.y - LIFT);
    expect(blockRect(shown).centre).toBeCloseTo(AT.x);
    expect(shown.getAttribute("aria-label")).toContain(words.fightResult.victory);
  });

  describe("on a phone, where its plate meets the reward", () => {
    const at = { x: 250, y: 260 };
    const shownWith = (y: number) => {
      act(() => onPage(360, 590));
      act(() => showVictoryBurst(WOOD, at, [{ x: at.x - 60, y, width: 47, height: 300 }]));
      return blockRect(shownBurst()!, gameLayers.scale);
    };
    const wordless = () => shownWith(-220);

    it("lowers the reward under the end of its stamina bar", () => {
      const usual = wordless();
      expect(shownWith(usual.top + 8 - 300).top).toBeCloseTo(usual.top + 8);
    });

    it("lifts the reward over its top", () => {
      const usual = wordless();
      expect(shownWith(usual.bottom - 8).bottom).toBeCloseTo(usual.bottom - 8);
    });
  });

  it("stands the word on the fallen where no room is left over the army and no reward tells the win", () => {
    const paidNothing = clearOf(null);
    const army = { x: AT.x, y: 10, width: 50, height: placed(paidNothing, []).top };
    const shown = burst(paidNothing, [army])!;
    const { top, bottom, centre } = blockRect(shown);
    expect(shown.textContent).toBe(words.fightResult.victory);
    expect([centre, (top + bottom) / 2]).toEqual([expect.closeTo(AT.x), expect.closeTo(AT.y)]);
    expect(top).toBeGreaterThan(army.y + army.height);
  });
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
