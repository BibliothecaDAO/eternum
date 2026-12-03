import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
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
import { acceptGameSyncStoryEvent, resetGameSyncStoryEvents } from "@/hooks/store/use-story-events-store";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { configManager, DEEP_DEPTH, readExpeditionRules } from "@bibliothecadao/eternum";
import { RELIC_KINDS } from "@/ui/design-system/domain-icon-meaning";
import { RELIC_WORDS } from "@/ui/design-system/kit/words";

import { formatShortDuration } from "@bibliothecadao/types";
import { OpeningProvider } from "../opening/opening-context";
import { useOpeningStore } from "../opening/opening-store";
import { useOpening } from "../opening/use-opening";
import { campBeside } from "../sites/site-fixture";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { ArmyRelicSlots } from "./army-relic-slots";
import { hasArmyRelics, readArmyRelics, relicFillPress } from "./army-relics";
import { ShopOpener } from "../shop/shop-sheet";
import { relicDuration, relicSeconds } from "./relic-catalog";

let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  act(() => root?.unmount());
  resetGameSyncStoryEvents();
  clock.now = 1_000;
  vi.useRealTimers();
});

const armyWithRelics = () => {
  const { store } = campBeside();
  configManager.setActiveGame(1);
  store.applyFacts([
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: {
        game_id: 1,
        explorer_id: 201,
        blade: 2,
        ward: 0,
        plunder: 1,
        stamina_regen: 0,
        antidote: 3,
      },
    },
    {
      model: "ArmyRelicEffect",
      key: "0xa2",
      value: { game_id: 1, explorer_id: 201, kind: "Ward", rank: 3, expires_at: 2_800 },
    },
  ] as never);
  return store;
};

const draw = (store: ReturnType<typeof armyWithRelics>, ethereal?: number, openShop: (() => void) | null = null) => {
  const apply = vi.fn(() => Promise.resolve({ transaction_hash: "0x1" }));
  const useItem = vi.fn(() => Promise.resolve({ transaction_hash: "0x2" }));
  const host = document.createElement("div");
  root = createRoot(host);
  act(() =>
    root!.render(
      <ShopOpener.Provider value={openShop}>
        <GameProvider
          value={{ store, systemCalls: { apply_relic: apply, use_item: useItem } } as unknown as GameClientSetup}
          account={{ address: "0x111", account: { address: "0x111" } } as never}
        >
          <ArmyRelicSlots explorerId={201} ethereal={ethereal} />
        </GameProvider>
      </ShopOpener.Provider>,
    ),
  );
  return { host, apply, useItem };
};

it("renders the 5-slot dock with Roman tier gems, active summary, and selected action tray", () => {
  const store = armyWithRelics();
  const rules = store.require("SliceRules", { game_id: 1 });
  const { host } = draw(store);
  expect(host.querySelector("[data-relics-summary]")?.textContent).toBe(RELIC_WORDS.activeCount(1, 5));
  const slots = [...host.querySelectorAll("[data-relic-slot]")].map((node) => node.getAttribute("data-relic-slot"));
  expect(slots).toEqual(["Blade", "Ward", "Plunder", "StaminaRegen", "Antidote"]);
  expect(host.querySelector('[data-relic-running="Ward"]')?.textContent).toBe("30m");
  expect(host.querySelector('[data-relic-carried-duration="Blade"]')?.textContent).toBe(
    formatShortDuration(relicSeconds({ kind: "Blade", rank: 2 }, rules)),
  );
  expect(host.querySelector('[data-relic-carried-duration="Antidote"]')?.textContent).toBe(
    formatShortDuration(relicSeconds({ kind: "Antidote", rank: 3 }, rules)),
  );
  expect(host.querySelector('[data-relic-tray="Blade"]')?.textContent).toContain(
    RELIC_WORDS.lasts(relicDuration({ kind: "Blade", rank: 2 }, rules)),
  );
  expect(host.querySelector('[data-relic-slot="Blade"] .ui-tier')?.textContent).toBe("II");
  expect(host.querySelector('[data-relic-slot="Antidote"] .ui-tier')?.textContent).toBe("III");
  expect(host.textContent).not.toMatch(/\bR[1-5]\b/);
  expect(host.textContent).not.toMatch(/free to activate anywhere/i);
  expect(host.textContent).not.toMatch(/blocks pickup while active/i);
});

it("activates the selected relic kind with expected_rank and opens the tier ladder tooltip", async () => {
  const store = armyWithRelics();
  const rules = store.require("SliceRules", { game_id: 1 });
  const { host, apply } = draw(store);
  act(() => host.querySelector<HTMLButtonElement>('[data-relic-slot="Plunder"]')!.click());
  const info = host.querySelector<HTMLButtonElement>(
    `button[aria-label="${RELIC_WORDS.tierInfoLabel(RELIC_WORDS.kinds.Plunder)}"]`,
  )!;
  act(() => info.click());
  const ladder = host.querySelector('[data-relic-ladder="Plunder"]');
  expect(ladder?.textContent).toContain(RELIC_WORDS.mergeHint);
  expect(ladder?.querySelectorAll(".relic-ladder__row").length).toBe(nativeRuleConstants.ATTRIBUTE_CAP);
  expect(ladder?.textContent).toContain(relicDuration({ kind: "Plunder", rank: 1 }, rules));
  expect(ladder?.textContent).toContain(relicDuration({ kind: "Plunder", rank: 5 }, rules));
  act(() =>
    store.applyFacts([
      { model: "SliceRules", key: "0x100", value: { ...rules, relic_seconds_per_rank: 450 } },
    ] as never),
  );
  expect(host.querySelector('[data-relic-tray="Plunder"]')?.textContent).toContain(
    RELIC_WORDS.lasts(relicDuration({ kind: "Plunder", rank: 1 }, { relic_seconds_per_rank: 450 })),
  );
  expect(host.querySelector('[data-relic-ladder="Plunder"]')?.textContent).toContain(
    relicDuration({ kind: "Plunder", rank: 5 }, { relic_seconds_per_rank: 450 }),
  );
  const activate = host.querySelector<HTMLButtonElement>(
    `button[aria-label="${RELIC_WORDS.switchOn} Common ${RELIC_WORDS.kinds.Plunder}"]`,
  )!;
  await act(async () => activate.click());
  expect(apply).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledWith(expect.objectContaining({ entity_id: 201, kind: "Plunder", expected_rank: 1 }));
});

it("plays the 3-beat merge upgrade moment when RelicCollected merges a matching tier", () => {
  vi.useFakeTimers();
  const store = armyWithRelics();
  const { host } = draw(store);
  act(() => {
    store.applyFacts([
      {
        model: "ArmyRelics",
        key: "0xa1",
        value: { game_id: 1, explorer_id: 201, blade: 3, ward: 0, plunder: 1, stamina_regen: 0, antidote: 3 },
      },
    ] as never);
    acceptGameSyncStoryEvent(
      {
        model: "StoryEvent",
        key: "0x1",
        value: {
          game_id: 1,
          owner: "0x111",
          entity_id: 201,
          timestamp: 1_000,
          tx_hash: "0x99",
          event_position: { block_number: 5, transaction_hash: "0x99", transaction_index: 0, event_index: 1 },
          story: {
            RelicCollected: {
              explorer_id: 201,
              site_id: 90,
              kind: "Blade",
              found_rank: 2,
              previous_rank: 2,
              result_rank: 3,
              outcome: "Merged",
            },
          },
        },
      },
      { chainId: "0x1", worldAddress: "0x1", gameId: 1 },
    );
  });
  expect(host.querySelector('[data-relic-collect-badge="Merged"]')?.getAttribute("data-merge-beat")).toBe("1");
  expect(host.querySelector('[data-relic-slot="Blade"]')?.getAttribute("data-merge-beat")).toBe("1");
  act(() => vi.advanceTimersByTime(400));
  expect(host.querySelector('[data-relic-slot="Blade"]')?.getAttribute("data-merge-beat")).toBe("2");
  act(() => vi.advanceTimersByTime(450));
  expect(host.querySelector('[data-relic-slot="Blade"]')?.getAttribute("data-merge-beat")).toBe("3");
  expect(host.querySelector('[data-relic-collect-badge="Merged"]')?.textContent).toContain(
    RELIC_WORDS.mergedCallout("II", "III"),
  );
  act(() => {
    acceptGameSyncStoryEvent(
      {
        model: "StoryEvent",
        key: "0x2",
        value: {
          game_id: 1,
          owner: "0x222",
          entity_id: 999,
          timestamp: 1_001,
          tx_hash: "0x9a",
          event_position: { block_number: 6, transaction_hash: "0x9a", transaction_index: 0, event_index: 1 },
          story: {
            RelicCollected: {
              explorer_id: 999,
              site_id: 91,
              kind: "Ward",
              found_rank: 1,
              previous_rank: 0,
              result_rank: 1,
              outcome: "Collected",
            },
          },
        },
      },
      { chainId: "0x1", worldAddress: "0x1", gameId: 1 },
    );
  });
  act(() => vi.advanceTimersByTime(4_000));
  expect(host.querySelector('[data-relic-collect-badge="Merged"]')).toBeNull();
});

it.each([
  ["Collected", 0, 2, RELIC_WORDS.outcomeCollected],
  ["ReplacedActive", 3, 4, RELIC_WORDS.outcomeReplacedActive("III", "IV")],
] as const)("shows the carried relic receipt for %s", (outcome, previousRank, resultRank, receipt) => {
  const { host } = draw(armyWithRelics());
  act(() =>
    acceptGameSyncStoryEvent(
      {
        model: "StoryEvent",
        key: "0x1",
        value: {
          game_id: 1,
          owner: "0x111",
          entity_id: 201,
          timestamp: 1_000,
          tx_hash: "0x99",
          event_position: { block_number: 5, transaction_hash: "0x99", transaction_index: 0, event_index: 1 },
          story: {
            RelicCollected: {
              explorer_id: 201,
              site_id: 90,
              kind: "Blade",
              found_rank: resultRank,
              previous_rank: previousRank,
              result_rank: resultRank,
              outcome,
            },
          },
        },
      },
      { chainId: "0x1", worldAddress: "0x1", gameId: 1 },
    ),
  );
  expect(host.querySelector(`[data-relic-collect-badge="${outcome}"]`)?.textContent).toBe(
    `${RELIC_WORDS.kinds.Blade} · ${receipt}`,
  );
});

it("always shows the 5 empty relic slots on own armies with 0 relics and hides empty slots on readOnly armies", () => {
  const { store } = campBeside();
  configManager.setActiveGame(1);
  store.applyFacts([
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: { game_id: 1, explorer_id: 201, blade: 0, ward: 0, plunder: 0, stamina_regen: 0, antidote: 0 },
    },
  ] as never);
  const { host } = draw(store as never);
  expect(host.querySelector("[data-army-relics]")).not.toBeNull();
  expect(host.querySelector("[data-relics-summary]")?.textContent).toBe(RELIC_WORDS.activeCount(0, 5));
  const emptySlots = [...host.querySelectorAll<HTMLButtonElement>("[data-relic-slot]")];
  expect(emptySlots.map((node) => node.getAttribute("data-relic-slot"))).toEqual([
    "Blade",
    "Ward",
    "Plunder",
    "StaminaRegen",
    "Antidote",
  ]);
  expect(emptySlots.every((node) => node.getAttribute("data-empty") === "true")).toBe(true);
  expect(host.querySelector("[data-relic-tray]")).toBeNull();

  act(() => emptySlots[0]!.click());
  expect(host.querySelector('[data-relic-tray="Blade"]')?.textContent).toContain(RELIC_WORDS.mergeHint);
  act(() => emptySlots[0]!.click());
  expect(host.querySelector("[data-relic-tray]")).toBeNull();

  act(() => root?.unmount());
  const readOnlyHost = document.createElement("div");
  root = createRoot(readOnlyHost);
  act(() =>
    root!.render(
      <GameProvider
        value={{ store, systemCalls: { apply_relic: vi.fn(), use_item: vi.fn() } } as unknown as GameClientSetup}
        account={{ address: "0x111", account: { address: "0x111" } } as never}
      >
        <ArmyRelicSlots explorerId={201} readOnly />
      </GameProvider>,
    ),
  );
  expect(readOnlyHost.innerHTML).toBe("");
});

it("never labels a carried relic slot as Empty when SliceRules duration is not yet loaded", () => {
  const store = armyWithRelics();
  store.applyFacts([
    ...RELIC_KINDS.filter((kind) => kind !== "Ward").map((kind, index) => ({
      model: "ArmyRelicEffect",
      key: `0xa${index + 3}`,
      value: { game_id: 1, explorer_id: 201, kind, rank: 0, expires_at: 0 },
    })),
    { model: "SliceRules", key: store.wireKeyOf("SliceRules", { game_id: 1 })!, value: null },
  ] as never);
  const { host } = draw(store);
  const blade = host.querySelector('[data-relic-slot="Blade"]')!;
  const stamina = host.querySelector('[data-relic-slot="StaminaRegen"]')!;
  expect(blade.querySelector(".ui-tier")?.textContent).toBe("II");
  expect(blade.querySelector("[data-relic-empty-duration]")).toBeNull();
  expect(blade.textContent).not.toContain(RELIC_WORDS.empty);
  expect(stamina.querySelector("[data-relic-empty-duration]")?.textContent).toBe(RELIC_WORDS.empty);
});

it("offers 1-tap Fill Relics even when 0 relics are carried, calls use_item(FillRelics), and hides in Deep", async () => {
  const { store } = campBeside();
  configManager.setActiveGame(1);
  store.applyFacts([
    ...sellingFragments(store),
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: { game_id: 1, explorer_id: 201, blade: 0, ward: 0, plunder: 0, stamina_regen: 0, antidote: 0 },
    },
    {
      model: "AccountItem",
      key: "0x17e2",
      value: { game_id: 1, account: "0x111", item_kind: "FillRelics", count: 2 },
    },
  ] as never);
  const { host, useItem } = draw(store as never);
  const fillButton = host.querySelector<HTMLButtonElement>("[data-held-item=FillRelics][data-held-item-press=use]");
  expect(fillButton?.textContent).toBe(RELIC_WORDS.fillEmpty(5, 2));
  await act(async () => fillButton!.click());
  expect(useItem).toHaveBeenCalledWith(expect.objectContaining({ itemKind: "FillRelics", explorerId: 201 }));

  act(() => root?.unmount());
  const deep = draw(store as never, DEEP_DEPTH);
  expect(deep.host.querySelector("[data-held-item=FillRelics][data-held-item-press=use]")).toBeNull();

  act(() => root?.unmount());
  store.applyFacts(sellingFragments(store, ["BuySeal"]) as never);
  const sealOnly = draw(store as never);
  expect(sealOnly.host.querySelector("[data-held-item=FillRelics][data-held-item-press=use]")).toBeNull();
});

it("shows Fill ×0 with empty slots and none held, opening the shop instead of using one, and hides it read-only or while the account is unknown", async () => {
  const { store } = campBeside();
  configManager.setActiveGame(1);
  store.applyFacts([
    ...sellingFragments(store),
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: { game_id: 1, explorer_id: 201, blade: 0, ward: 0, plunder: 0, stamina_regen: 0, antidote: 0 },
    },
  ] as never);
  const openShop = vi.fn();
  const { host, useItem } = draw(store as never, undefined, openShop);
  const zero = host.querySelector<HTMLButtonElement>("[data-held-item=FillRelics][data-held-item-press=shop]");
  expect(zero?.textContent).toBe(RELIC_WORDS.fillEmpty(5, 0));
  await act(async () => zero!.click());
  expect(openShop).toHaveBeenCalledOnce();
  expect(useItem).not.toHaveBeenCalled();

  act(() => root?.unmount());
  const inspected = document.createElement("div");
  root = createRoot(inspected);
  act(() =>
    root!.render(
      <ShopOpener.Provider value={openShop}>
        <GameProvider
          value={{ store, systemCalls: { apply_relic: vi.fn(), use_item: useItem } } as unknown as GameClientSetup}
          account={{ address: "0x111", account: { address: "0x111" } } as never}
        >
          <ArmyRelicSlots explorerId={201} readOnly />
        </GameProvider>
      </ShopOpener.Provider>,
    ),
  );
  expect(inspected.querySelector("[data-held-item]")).toBeNull();

  act(() => root?.unmount());
  const unknown = document.createElement("div");
  root = createRoot(unknown);
  act(() =>
    root!.render(
      <ShopOpener.Provider value={openShop}>
        <GameProvider
          value={{ store, systemCalls: { apply_relic: vi.fn(), use_item: useItem } } as unknown as GameClientSetup}
          account={{ account: null } as never}
        >
          <ArmyRelicSlots explorerId={201} />
        </GameProvider>
      </ShopOpener.Provider>,
    ),
  );
  expect(unknown.querySelector("[data-army-relics]")).not.toBeNull();
  expect(unknown.querySelector("[data-held-item]")).toBeNull();
});

it("shows the 5 empty relic slots before FillRelics arrives and unlocks the relic moment when FillRelics updates 0 -> 11", async () => {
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
    return (
      <OpeningProvider opened={opened}>
        <ArmyRelicSlots explorerId={201} />
      </OpeningProvider>
    );
  };

  const useItem = vi.fn(() => Promise.resolve({ transaction_hash: "0x2" }));
  const host = document.createElement("div");
  root = createRoot(host);
  act(() =>
    root!.render(
      <GameProvider
        value={{ store, systemCalls: { apply_relic: vi.fn(), use_item: useItem } } as unknown as GameClientSetup}
        account={{ address: "0x111", account: { address: "0x111" } } as never}
      >
        <Harness />
      </GameProvider>,
    ),
  );
  expect(lastOpened).toBeInstanceOf(Set);
  expect((lastOpened as Set<string>).has("relic")).toBe(false);
  expect(host.querySelectorAll("[data-relic-slot]")).toHaveLength(5);
  expect(host.querySelector("[data-held-item=FillRelics][data-held-item-press=use]")).toBeNull();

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
  expect(host.querySelector("[data-army-relics]")).not.toBeNull();
  const fillButton = host.querySelector<HTMLButtonElement>("[data-held-item=FillRelics][data-held-item-press=use]");
  expect(fillButton?.textContent).toBe(RELIC_WORDS.fillEmpty(5, 11));
  await act(async () => fillButton!.click());
  expect(useItem).toHaveBeenCalledWith(expect.objectContaining({ itemKind: "FillRelics", explorerId: 201 }));
});

it("shows readOnly relics on inspected armies even before the viewer unlocks relic-slots, and detects active-only relics", () => {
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
          <ArmyRelicSlots explorerId={201} readOnly />
        </OpeningProvider>
      </GameProvider>,
    ),
  );
  expect(host.querySelector("[data-army-relics]")).not.toBeNull();
  expect(host.querySelector('[data-relic-running="Ward"]')?.textContent).toBe("30m");
  expect(host.querySelector("[data-held-item=FillRelics][data-held-item-press=use]")).toBeNull();
});
