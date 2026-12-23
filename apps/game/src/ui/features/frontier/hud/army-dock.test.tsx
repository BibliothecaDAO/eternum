import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { onChainClock } from "@/testing/chain-clock";

const layout = { current: "phone" };
vi.mock("@/hooks/helpers/use-compact-hud", async (original) => ({
  ...(await original<typeof import("@/hooks/helpers/use-compact-hud")>()),
  useHudLayout: () => layout.current,
}));

import { useUIStore } from "@/hooks/store/use-ui-store";
import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { getBlockTimestamp, oathBit, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { armyCap } from "@bibliothecadao/eternum/troop-stamina";
import { nativeOathConstants, type GameClientSetup } from "@bibliothecadao/eternum/game-client";

import { frontierDay } from "../deploy/deploy-fixture";
import { oathName } from "../army/oath-details";
import { ArmyDock } from "./army-dock";
import { frontierSeasonOnePreset } from "../../../../../../../config/source/frontier/season-one";
import { RealmLevels, sharedWords, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

beforeEach(() => onChainClock(350));

const slotRow = (slot: HTMLButtonElement) => slot.closest<HTMLElement>(".frontier-slot") ?? slot;

const BELOW_SURFACE = sharedWords.layerNames
  .slice(1)
  .map((name) => `[aria-label="${name}"]`)
  .join(",");

afterEach(() => {
  setBlockTimestampSource(null);
  vi.restoreAllMocks();
  useUIStore.getState().setPendingMilitaryAction(null);
});

it.each(["phone", "desktop"])("shows every open slot and its start on %s, and opens the chosen slot", (mode) => {
  layout.current = mode;
  const { store, row } = frontierDay(RealmLevels.City);
  // Slot 2 is fresh today; slot 3's army was released this second with 7 stamina left.
  store.applyFacts([
    {
      model: "RealmSlot",
      key: "0x92",
      value: {
        game_id: 1,
        structure_id: 7,
        day: 0,
        refills: 0,
        oaths: oathBit(nativeOathConstants.TITANS),
        slot: 2,
        explorer_id: 0,
        stamina: { amount: "7", settled_at: String(getBlockTimestamp().currentDefaultTick), remainder: 0 },
      },
    },
  ] as never);
  const titansMax = 150 + nativeOathConstants.TITANS_STAMINA;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <ArmyDock realm={row} armies={[]} />
      </GameProvider>,
    ),
  );
  try {
    const slots = [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Deploy"]')];
    const startOf = (slot: HTMLButtonElement) => {
      const row = slotRow(slot);
      return [
        row.dataset.tip,
        row.querySelector('[role="meter"]')?.getAttribute("aria-valuenow"),
        [...row.querySelectorAll("[data-kept-oaths] [role=img]")].map((oath) => oath.getAttribute("aria-label")),
      ];
    };
    expect(slots.map(startOf)).toEqual([
      [`${words.startsOn("Army 2", "150/150", true)}.`, "150", []],
      [`${words.startsOn("Army 3", `7/${titansMax}`, false)}.`, "7", [oathName(nativeOathConstants.TITANS)]],
    ]);
    if (mode === "desktop") {
      expect(slots.map((slot) => slot.dataset.kind)).toEqual(["secondary", "secondary"]);
    }
    act(() => slots[1].click());
    expect(useUIStore.getState().pendingMilitaryAction).toMatchObject({ structureId: 7, slot: 2 });
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it("orders the open slots by the stamina their army would start with, most first, and pulses the first", () => {
  layout.current = "phone";
  const { store, row } = frontierDay(RealmLevels.City);
  store.applyFacts([
    {
      model: "RealmSlot",
      key: "0x91",
      value: {
        game_id: 1,
        structure_id: 7,
        day: 0,
        refills: 0,
        oaths: 0,
        slot: 1,
        explorer_id: 0,
        stamina: { amount: "7", settled_at: String(getBlockTimestamp().currentDefaultTick), remainder: 0 },
      },
    },
  ] as never);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <ArmyDock realm={row} armies={[]} />
      </GameProvider>,
    ),
  );
  try {
    const pulsing = [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Deploy"]')].map((slot) => [
      slot.dataset.tip,
      slot.dataset.pulse !== undefined,
    ]);
    expect(pulsing).toEqual([
      [`${words.startsOn("Army 3", "150/150", true)}.`, true],
      [`${words.startsOn("Army 2", "7/150", false)}.`, false],
    ]);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

/**
 * Two armies out, as useDockArmies reads them: 1,498 troops whose Homecoming returns 134, through the spire in
 * Ethereal II, and one of a single troop on the surface.
 */
const ARMIES_OUT = [
  { explorerId: 201, number: 1, troops: 1_498, returnsHome: 134, ethereal: 2 as const },
  { explorerId: 202, number: 2, troops: 1, returnsHome: 0, ethereal: undefined },
].map((army) => ({
  ...army,
  troopsFact: {} as never,
  label: `Army ${army.number}`,
  kind: "Knights",
  art: "knight-t1" as const,
  stamina: { current: 60, max: 120, perExplore: 20 },
  secondsToFull: undefined,
}));

it.each(["phone", "desktop"] as const)(
  "marks on a %s each army in an Ethereal layer with that layer's painting and no words, and an army on the surface with nothing",
  (size) => {
    layout.current = size;
    useAccountStore.setState({ account: { address: "0x111" } as never });
    const { store, row } = frontierDay(RealmLevels.City);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
          <ArmyDock realm={row} armies={ARMIES_OUT} />
        </GameProvider>,
      ),
    );
    try {
      // Each army's own button: the layer's name, and the numeral it shows beside the layer's painting.
      const marks = ARMIES_OUT.map(({ label }) => {
        const mark = host.querySelector(`button[aria-label="${label}"]`)!.querySelector(BELOW_SURFACE);
        return mark && [mark.getAttribute("aria-label"), mark.textContent, mark.querySelector("img")?.dataset.icon];
      });
      expect(marks).toEqual([["Hollow", "", "depth-2"], null]);
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  },
);

it.each(["phone", "desktop"] as const)(
  "on a founded Realm with no army on %s, offers open Deploy slots, each with the stamina its army starts on",
  (size) => {
    layout.current = size;
    useAccountStore.setState({ account: { address: "0x111" } as never });
    const { store, row } = frontierDay(RealmLevels.City);
    const startingKnights = frontierSeasonOnePreset.balance.startingResources.find(
      (entry) => entry.resource === ResourcesIds.Knight,
    )!.amount;
    const startingWheat = frontierSeasonOnePreset.balance.startingResources.find(
      (entry) => entry.resource === ResourcesIds.Wheat,
    )!.amount;
    store.applyFacts([
      {
        model: "RealmSlot",
        key: "0x9",
        value: {
          game_id: 1,
          structure_id: 7,
          day: 0,
          refills: 0,
          oaths: 0,
          slot: 0,
          explorer_id: 0,
          stamina: { amount: "150", settled_at: "350", remainder: 0 },
        },
      },
      {
        model: "ResourceBalance",
        key: "0x8",
        value: {
          game_id: 1,
          entity_id: 7,
          resource_type: ResourcesIds.Knight,
          balance: String(BigInt(startingKnights) * RESOURCE_PRECISION_BIGINT),
        },
      },
      {
        model: "ResourceBalance",
        key: "0xc",
        value: {
          game_id: 1,
          entity_id: 7,
          resource_type: ResourcesIds.Wheat,
          balance: String(BigInt(startingWheat) * RESOURCE_PRECISION_BIGINT),
        },
      },
    ] as never);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
          <ArmyDock realm={row} armies={[]} />
        </GameProvider>,
      ),
    );
    try {
      const slots = [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Deploy"]')];
      expect(slots).toHaveLength(armyCap(store, { game_id: 1, entity_id: 7 })!.most);
      const start = (slot: HTMLButtonElement) => {
        const row = slotRow(slot);
        return [row.querySelector('[role="meter"]') !== null, row.querySelector(".frontier-slot__detail")];
      };
      expect(slots.map(start)).toEqual(slots.map(() => [true, null]));
      if (size === "desktop") {
        expect(slots.map((slot) => slot.dataset.kind)).toEqual(slots.map(() => "secondary"));
      }
      expect(slotRow(slots[0]).querySelector('[role="meter"]')?.getAttribute("aria-valuenow")).toBe("150");
      expect(slotRow(slots[0]).dataset.tip).toBe(`${words.startsOn("Army 1", "150/150", false)}.`);
      act(() => slots[0].click());
      expect(useUIStore.getState().pendingMilitaryAction).toMatchObject({ structureId: 7, slot: 0 });
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  },
);
