import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const clock = vi.hoisted(() => ({ now: 1_000 }));
vi.mock("@/hooks/helpers/use-block-timestamp", () => ({
  useCurrentBlockTimestamp: () => clock.now,
  useCurrentDefaultTick: () => clock.now,
  useCoarseCurrentDefaultTick: () => clock.now,
  useNowSeconds: () => clock.now,
  useCoarseNowSeconds: () => clock.now,
  useNowMs: () => clock.now * 1_000,
}));

import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { useArmyRelics } from "./use-army-relics";
import { GameProvider } from "@/hooks/context/game-context";
import { resetGameSyncStoryEvents } from "@/hooks/store/use-story-events-store";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { configManager, DEEP_DEPTH, readExpeditionRules } from "@bibliothecadao/eternum";

import { useOpeningStore } from "../opening/opening-store";
import { useOpening } from "../opening/use-opening";
import { campBeside } from "../sites/site-fixture";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { hasArmyRelics, readArmyRelics, relicFillPress } from "./army-relics";

let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  act(() => root?.unmount());
  resetGameSyncStoryEvents();
  clock.now = 1_000;
  vi.useRealTimers();
});

it("reaches the tutorial's relic lesson once a Fill Relics is held", () => {
  clock.now = 350;
  const { store } = campBeside();
  configManager.setActiveGame(1);
  configManager.setStore(store);
  store.applyFacts([
    ...sellingFragments(store),
    {
      model: "RaceGoal",
      key: "0x910",
      value: {
        game_id: 1,
        season_days: 14,
        height: 500,
      },
    },
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: { game_id: 1, explorer_id: 201, blade: 0, ward: 0, plunder: 0, stamina_regen: 0, antidote: 0 },
    },
  ] as never);
  useOpeningStore.setState({
    owner: null,
    loaded: true,
    status: "signed-out",
    reached: new Set(),
    seen: new Set(),
    unsent: { reached: new Set(), seen: new Set() },
    onDevice: false,
    showing: null,
    confirmed: null,
  });

  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const rules = readExpeditionRules(store, 1)!;
  let lastOpened: unknown;
  const Harness = () => {
    const { opened } = useOpening(rules, realm);
    lastOpened = opened;
    return null;
  };

  root = createRoot(document.createElement("div"));
  act(() =>
    root!.render(
      <GameProvider
        value={{ store, systemCalls: { apply_relic: vi.fn(), use_item: vi.fn() } } as unknown as GameClientSetup}
        account={{ address: "0x111", account: { address: "0x111" } } as never}
      >
        <Harness />
      </GameProvider>,
    ),
  );
  expect(lastOpened).toBeInstanceOf(Set);
  expect((lastOpened as Set<string>).has("relic")).toBe(false);

  act(() => {
    store.applyFacts([
      {
        model: "AccountItem",
        key: "0x17e2",
        value: { game_id: 1, account: "0x111", item_kind: "FillRelics", count: 11 },
      },
    ] as never);
  });

  expect((lastOpened as Set<string>).has("relic")).toBe(true);
});

const withRunningWard = () => {
  const { store } = campBeside();
  configManager.setActiveGame(1);
  configManager.setStore(store);
  store.applyFacts([
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: { game_id: 1, explorer_id: 201, blade: 0, ward: 0, plunder: 0, stamina_regen: 0, antidote: 0 },
    },
    {
      model: "ArmyRelicEffect",
      key: "0xa2",
      value: { game_id: 1, explorer_id: 201, kind: "Ward", rank: 3, expires_at: 2_800 },
    },
  ] as never);

  return store;
};

it("updates the dock on each active second and leaves it alone after expiry", () => {
  const store = withRunningWard();
  const shown: (number | undefined)[] = [];
  const Dock = () => {
    const relics = useArmyRelics(201);
    shown.push(relics?.running[0]?.secondsLeft);
    return null;
  };
  const tick = (currentBlockTimestamp: number) =>
    act(() => {
      useBlockTimestampStore.setState({ currentBlockTimestamp });
    });
  const before = useBlockTimestampStore.getState();
  try {
    tick(2798);
    root = createRoot(document.createElement("div"));
    act(() =>
      root!.render(
        <GameProvider value={{ store, systemCalls: {} } as never} account={{ address: "0x111" } as never}>
          <Dock />
        </GameProvider>,
      ),
    );
    tick(2799);
    tick(2800);
    tick(2801);
    expect(shown).toEqual([2, 1, undefined]);
  } finally {
    act(() => useBlockTimestampStore.setState(before, true));
  }
});

it("counts an army with only a running relic as holding some, and fills its slots only where the game lets it", () => {
  const store = withRunningWard();
  const relics = readArmyRelics(store, 1, 201, 1_000);
  expect(hasArmyRelics(relics)).toBe(true);
  const sold = { useItem: true, shop: true };
  expect(relicFillPress(relics, sold, undefined, 11)?.action).toBe("use");
  expect(relicFillPress(relics, sold, DEEP_DEPTH, 11)).toBeNull();
  expect(relicFillPress(relics, { useItem: false, shop: true }, undefined, 11)).toBeNull();
  expect(relicFillPress(relics, sold, undefined, 0)?.action).toBe("shop");
  expect(relicFillPress(relics, { useItem: true, shop: false }, undefined, 0)).toBeNull();
  expect(relicFillPress(relics, sold, undefined, undefined)).toBeNull();
});
