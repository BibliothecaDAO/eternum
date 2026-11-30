// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/helpers/use-block-timestamp", () => ({
  useBlockTimestamp: () => ({ currentBlockTimestamp: 350, currentDefaultTick: 3, currentArmiesTick: 3 }),
  useCurrentDefaultTick: () => 3,
  useCurrentBlockTimestamp: () => 350,
}));

import { GameProvider } from "@/hooks/context/game-context";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { StructureType } from "@bibliothecadao/types";
import rowFixture from "../../../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { TransferTroopsContainer } from "./transfer-troops-container";
import { TransferDirection } from "./transfer-troops/transfer-direction";
import { TRANSFER_TROOPS } from "@/ui/design-system/kit/words";
import { HudWindow } from "@/ui/design-system/kit/hud-elements";

const PRECISION = 1_000_000_000n;
const HYPERSTRUCTURE = 900;
const EXPLORER = 201;
const ARMY = 202;
const set = (key: string, model: string, value: Record<string, unknown>) => ({ model, key, value });
const troops = (count: bigint, category = "Knight", tier = "T1") => ({
  ...rowFixture.expected.value.troops,
  category,
  tier,
  count: String(count * PRECISION),
  stamina: { Inline: { amount: "100", settled_at: "360", remainder: 0 } },
});

afterEach(() => {
  setBlockTimestampSource(null);
  vi.restoreAllMocks();
});

const reinforce = (
  guards: Record<number, ReturnType<typeof troops>> = {},
  armyBeside?: ReturnType<typeof troops>,
  prepare?: (store: GameClientSetup["store"]) => void,
) => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const { store } = frontierDay();
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  store.applyFacts([
    set("0x900", "Structure", {
      ...realm,
      entity_id: HYPERSTRUCTURE,
      base: { ...realm.base, category: StructureType.Hyperstructure, troop_max_guard_count: 4, level: 0 },
    }),
    ...[0, 1, 2, 3].map((slot) =>
      set(`0x90${slot + 1}`, "Guard", {
        game_id: 1,
        structure_id: HYPERSTRUCTURE,
        slot,
        troops: guards[slot] ?? troops(0n, "Archer", "T2"),
        destroyed_tick: 0,
        oaths: 0,
      }),
    ),
    set("0x74", "ExplorerTroops", { game_id: 1, explorer_id: EXPLORER, owner: 7, troops: troops(19_145n) }),
    ...(armyBeside
      ? [set("0x75", "ExplorerTroops", { game_id: 1, explorer_id: ARMY, owner: 7, troops: armyBeside })]
      : []),
  ] as never);

  prepare?.(store);
  const systemCalls = {
    explorer_guard_swap: vi.fn(),
    explorer_explorer_swap: vi.fn(),
    troop_troop_adjacent_transfer: vi.fn(),
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls } as unknown as GameClientSetup}
        account={{ address: "0x111" } as never}
      >
        {/* In its window, as the game opens it: the window's foot holds the verb. */}
        <HudWindow title="Transfer Troops & Relics" size="page" onClose={() => {}}>
          <TransferTroopsContainer
            selectedEntityId={EXPLORER}
            targetEntityId={armyBeside ? ARMY : HYPERSTRUCTURE}
            selectedHex={{ x: 41, y: 12 }}
            targetHex={{ x: 42, y: 12 }}
            transferDirection={
              armyBeside ? TransferDirection.ExplorerToExplorer : TransferDirection.ExplorerToStructure
            }
            onTransferComplete={() => {}}
          />
        </HudWindow>
      </GameProvider>,
    ),
  );
  const button = (label: string) =>
    [...host.querySelectorAll("button")].find((element) => element.textContent?.includes(label));
  return {
    store,
    systemCalls,
    text: () => host.textContent ?? "",
    /** The form's refusals, said as alerts (a slot's own "Hit first" tag is part of its button, not a message). */
    errors: () =>
      [...host.querySelectorAll('[role="alert"]')]
        .filter((element) => !element.closest("button"))
        .map((element) => element.textContent),
    send: () => [...host.querySelectorAll("button")].at(-1)!,
    transfer: () => button("Transfer Troops"),
    choose: (slotName: string) => act(() => button(slotName)!.click()),
    sendMax: () => act(() => button("Max")!.click()),
    /** The troop count as it reads, after typing `text` into it as a player does. */
    typeCount: (text: string) => {
      const input = host.querySelector<HTMLInputElement>('input[aria-label="Troop count"]')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      return host.querySelector<HTMLInputElement>('input[aria-label="Troop count"]')!.value;
    },
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
};

describe("reinforcing a structure from an adjacent army", () => {
  it("opens without an error: the closed button says what to choose, until an amount is chosen", () => {
    const view = reinforce();
    expect(view.errors()).toEqual([]);
    expect(view.text()).not.toMatch(/please select/i);
    expect(view.send().textContent).toBe("Choose an amount");
    expect(view.send().disabled).toBe(true);
    view.sendMax();
    expect(view.send().textContent).toBe("Transfer Troops");
    expect(view.send().disabled).toBe(false);
    view.unmount();
  });

  it("keeps the troop count the player typed, as the old count did: its sign and its whole part", () => {
    const view = reinforce();
    expect(view.typeCount("-500")).toBe("0");
    expect(view.typeCount("1.5")).toBe("1");
    expect(view.typeCount("250")).toBe("250");
    expect(view.send().textContent).toBe("Transfer Troops");
    view.unmount();
  });

  it("sends T1 knights into an empty guard slot, whatever type the slot last held", () => {
    const view = reinforce();
    view.sendMax();
    expect(view.text()).not.toMatch(/mismatch/i);
    expect(view.transfer()?.disabled).toBe(false);
    view.unmount();
  });

  it("sends T1 knights into a slot already holding T1 knights", () => {
    const view = reinforce({ 0: troops(500n), 1: troops(500n), 2: troops(500n), 3: troops(500n) });
    view.sendMax();
    expect(view.text()).not.toMatch(/mismatch/i);
    expect(view.transfer()?.disabled).toBe(false);
    view.unmount();
  });

  it("refuses T1 knights into a slot holding T2 paladins, and names both types", () => {
    const paladins = troops(500n, "Paladin", "T2");
    const view = reinforce({ 0: paladins, 1: paladins, 2: paladins, 3: paladins });
    view.choose("Inner Wall");
    view.sendMax();
    expect(view.text()).toContain("Troops differ");
    expect(view.text()).toContain("T1 Knight ≠ T2 Paladin");
    expect(view.transfer()?.disabled).toBe(true);
    view.unmount();
  });
});

describe("a destination already at its deployment cap", () => {
  /** The most T1 troops one army or guard slot holds, as the game's config sets it. */
  const cap = () => {
    frontierDay();
    return BigInt(configManager.getMaxArmySize(0, "T1" as never));
  };

  it("says calmly that a full guard slot takes no more, before any amount or press", () => {
    const full = troops(cap());
    const view = reinforce({ 0: full, 1: full, 2: full, 3: full });
    expect(view.errors()).toEqual([]);
    expect(view.text()).toContain("is full:");
    expect(view.send().textContent).toBe("Transfer Troops");
    expect(view.send().disabled).toBe(true);
    view.unmount();
  });

  it("says calmly that a full army takes no more, before any amount or press", () => {
    const view = reinforce({}, troops(cap()));
    expect(view.errors()).toEqual([]);
    expect(view.text()).toContain("The army is full");
    expect(view.send().textContent).toBe("Transfer Troops");
    expect(view.send().disabled).toBe(true);
    view.unmount();
  });

  it("tells, without an error, that the amount chosen fills the destination", () => {
    const view = reinforce({ 0: troops(cap() - 10n) }, undefined);
    view.choose("Inner Wall");
    view.sendMax();
    expect(view.errors()).toEqual([]);
    expect(view.text()).toContain("will hit its deployment cap");
    expect(view.send().disabled).toBe(false);
    view.unmount();
  });
});

it("leaves Deep slots to the Deep site sheet", () => {
  const view = reinforce({}, undefined, (store) => {
    const site = store.require("Structure", { game_id: 1, entity_id: HYPERSTRUCTURE });
    store.applyFacts([
      set("0x900", "Structure", { ...site, base: { ...site.base, category: StructureType.DeepSite } }),
    ] as never);
  });
  expect(view.text()).toContain(TRANSFER_TROOPS.deepSite);
  expect(view.transfer()).toBeUndefined();
  expect(view.systemCalls.explorer_guard_swap).not.toHaveBeenCalled();
  view.unmount();
});
