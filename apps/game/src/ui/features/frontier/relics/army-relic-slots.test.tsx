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

import { GameProvider } from "@/hooks/context/game-context";
import { resetGameSyncStoryEvents } from "@/hooks/store/use-story-events-store";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { configManager, DEEP_DEPTH, readExpeditionRules } from "@bibliothecadao/eternum";

import { OpeningProvider } from "../opening/opening-context";
import { useOpeningStore } from "../opening/opening-store";
import { useOpening } from "../opening/use-opening";
import { campBeside } from "../sites/site-fixture";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { ArmyRelicSlots } from "./army-relic-slots";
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
      model: "RaceRules",
      key: "0x910",
      value: {
        game_id: 1,
        season_days: 14,
        stage_height: 100,
        clear_mist_percent: 100,
        second_wind_percent: 100,
        pale_moon_percent: 100,
        spoils_percent: 100,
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

it("shows an inspected army's relics once it holds one, a running one alone included", () => {
  const { store } = campBeside();
  configManager.setActiveGame(1);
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

  const relics = readArmyRelics(store, 1, 201, 1_000);
  expect(hasArmyRelics(relics)).toBe(true);
  const sold = { useItem: true, shop: true };
  expect(relicFillPress(relics, sold, undefined, 11)?.action).toBe("use");
  expect(relicFillPress(relics, sold, DEEP_DEPTH, 11)).toBeNull();
  expect(relicFillPress(relics, { useItem: false, shop: true }, undefined, 11)).toBeNull();
  expect(relicFillPress(relics, sold, undefined, 0)?.action).toBe("shop");
  expect(relicFillPress(relics, { useItem: true, shop: false }, undefined, 0)).toBeNull();
  expect(relicFillPress(relics, sold, undefined, undefined)).toBeNull();

  const host = document.createElement("div");
  root = createRoot(host);
  act(() =>
    root!.render(
      <GameProvider
        value={{ store, systemCalls: { apply_relic: vi.fn(), use_item: vi.fn() } } as unknown as GameClientSetup}
        account={{ address: "0x111", account: { address: "0x111" } } as never}
      >
        <OpeningProvider opened={new Set()}>
          <ArmyRelicSlots explorerId={201} />
        </OpeningProvider>
      </GameProvider>,
    ),
  );
  expect(host.querySelector("[data-army-relics]")).not.toBeNull();
  expect(host.querySelector('[data-relic-running="Ward"]')?.textContent).toBe("30m");
});
