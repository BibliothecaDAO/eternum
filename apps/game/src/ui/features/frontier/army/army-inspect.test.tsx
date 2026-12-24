import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onChainClock } from "@/testing/chain-clock";

vi.mock("@/audio/unit-command-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/audio/unit-command-audio")>()),
  playUnitCommandSound: () => {},
}));
vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<unknown>) => {
    await sent;
    return "0x1";
  },
}));
vi.mock("@/hooks/helpers/use-query", () => ({ useQuery: () => ({ isMapView: true }) }));

const { tiles } = vi.hoisted(() => ({
  tiles: {
    current: [] as {
      occupierType: number;
      occupierId?: number;
      occupierIsStructure?: boolean;
      hexCoords: { col: number; row: number; alt?: boolean };
    }[],
  },
}));
vi.mock("@/hooks/use-world-spatial-tiles", () => ({
  useWorldSpatialTiles: (hexes: Array<{ col: number; row: number }>) =>
    tiles.current.filter((tile) =>
      hexes.some((hex) => hex.col === tile.hexCoords.col && hex.row === tile.hexCoords.row),
    ),
}));

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { deepArmyBattleScenario, RIVAL_DEEP_ARMY } from "@/lab/game/battle-target-scenario";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { words } from "@/ui/design-system/kit/words";
import { nativeOathConstants as oaths, type GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { nativeCommandBits } from "../../../../../../../contracts/l3/world-native/schema/commands.gen";
import { aspectName, TileOccupier } from "@bibliothecadao/types";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { useSelectionCard } from "../frontier-selection-sheet";
import { campBeside, otherArmyAt } from "../sites/site-fixture";

beforeEach(() => onChainClock(350));

const SelectionHost = ({ realm }: { realm: Parameters<typeof useSelectionCard>[0]["realm"] }) => (
  <>
    <DrawnSheet />
    {useSelectionCard({ realm, onResearch: () => undefined })?.sheet}
  </>
);

const RELATIONS = Object.values(words.armyInspect.relation);
const headOf = (sheet: Element): string => {
  const relation = [...sheet.querySelectorAll("*")]
    .map((part) => part.textContent!)
    .find((said) => RELATIONS.includes(said as (typeof RELATIONS)[number]));
  return [seenText(sheet.querySelector("h2")!), relation].filter(Boolean).join(" · ");
};
const orders = (within: Element): string[] =>
  [...within.querySelectorAll("button:not([aria-label])")].map((each) => seenText(each));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  useAccountStore.setState({ account: { address: "0x111" } as never });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useUIStore.setState({ isSpectating: false });
  useUIStore.getState().selectOnMap(null);
  useAccountStore.setState({ account: null });
  tiles.current = [];
  vi.restoreAllMocks();
});

const seedOtherArmyFacts = (store: ReturnType<typeof campBeside>["store"], col: number, row: number, ally: boolean) => {
  otherArmyAt(store, col, row);
  const progress = store.get("ArmyProgress", { game_id: 1, explorer_id: 301n });
  const progressKey = progress ? store.wireKeyOf("ArmyProgress", progress)! : "0xa902";
  const myAspect = store.get("HomeAspect", { game_id: 1, home: 7n });
  const otherAspect = store.get("HomeAspect", { game_id: 1, home: 9n });
  store.applyFacts([
    {
      model: "HomeAspect",
      key: myAspect ? store.wireKeyOf("HomeAspect", myAspect)! : "0xa900",
      value: { game_id: 1, home: 7n, aspect: 1 },
    },
    {
      model: "HomeAspect",
      key: otherAspect ? store.wireKeyOf("HomeAspect", otherAspect)! : "0xa901",
      value: { game_id: 1, home: 9n, aspect: ally ? 1 : 2 },
    },
    {
      model: "ArmyProgress",
      key: progressKey,
      value: {
        game_id: 1,
        explorer_id: 301n,
        logistics: 0,
        oath_slots: 2,
        oaths: 1 << (oaths.POWER - 1),
        oath_pick: 0,
      },
    },
    {
      model: "ArmyRelics",
      key: "0xa903",
      value: { game_id: 1, explorer_id: 301n, blade: 2, ward: 0, stamina_regen: 0, plunder: 0, antidote: 0 },
    },
    {
      model: "ArmyRelicEffect",
      key: "0xa904",
      value: { game_id: 1, explorer_id: 301n, kind: "Ward", rank: 1, expires_at: 950n },
    },
  ] as never);
};

describe("unified ArmyPanel inspection for enemy and allied armies across layers", () => {
  it("opens the read-only ArmyPanel for an allied army with PlayerName, Ally chip, Oaths, and Relics and zero actions", () => {
    const { store } = campBeside();
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    seedOtherArmyFacts(store, 512, 3584, true);
    tiles.current = [
      { occupierType: TileOccupier.ExplorerKnightT1, occupierId: 301, hexCoords: { col: 512, row: 3584 } },
    ];
    useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: { col: 512, row: 3584 } });

    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
          <SelectionHost realm={realm} />
        </GameProvider>,
      ),
    );

    const sheet = host.querySelector("[data-kit-sheet]")!;
    expect(sheet.getAttribute("aria-label")).toBe("300 Knights");
    expect(headOf(sheet)).toBe(`300 Knights · ${words.armyInspect.relation.ally}`);
    expect(sheet.querySelector("[data-army-owner]")?.textContent).toContain(aspectName(1));
    expect(sheet.querySelector("[data-stamina-line]")?.textContent).toContain("/");
    expect(sheet.querySelector("[data-troop-trait-strip]")).toBeNull();
    expect(
      sheet.querySelector(`[data-army-step="stats"] [role="img"][aria-label="${words.combatMark.blade}"]`),
    ).not.toBeNull();
    expect(sheet.querySelector("[data-oath-slots] button")).toBeNull();
    expect(sheet.querySelectorAll("[data-oath-slots] [data-filled]")).toHaveLength(1);
    expect(sheet.querySelectorAll("[data-oath-slots] [data-open]")).toHaveLength(1);
    expect(sheet.querySelector("[data-oath-effects]")?.textContent).toContain(words.pickEffect.battleDamageDealt);
    expect(sheet.querySelector("[data-army-relics]")).not.toBeNull();
    expect(sheet.querySelector("[data-held-item=FillRelics]")).toBeNull();
    expect([...sheet.querySelectorAll("button")].some((b) => b.textContent?.includes(words.relic.switchOn))).toBe(
      false,
    );
    expect(sheet.querySelector("[data-held-item=StaminaRefill]")).toBeNull();
    expect(sheet.querySelector('button[aria-label="Delete"]')).toBeNull();
    expect(orders(sheet)).toEqual([]);
    expect(buttonSeen(sheet, words.attack)).toBeUndefined();
  });

  it("opens the unified ArmyPanel for an enemy army in the Deep, showing forecast and Attack only when actionable", async () => {
    const scenario = deepArmyBattleScenario();
    const { store } = scenario;
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    const rivalAt = store.entityOccupancy(1, Number(RIVAL_DEEP_ARMY))!;
    const progress = store.require("ArmyProgress", { game_id: 1, explorer_id: RIVAL_DEEP_ARMY });
    store.applyFacts([
      {
        model: "ArmyProgress",
        key: store.wireKeyOf("ArmyProgress", progress)!,
        value: { ...progress, oath_slots: 2, oaths: 1 << (oaths.POWER - 1) },
      },
      {
        model: "ArmyRelics",
        key: "0xdab9",
        value: {
          game_id: 1,
          explorer_id: RIVAL_DEEP_ARMY,
          blade: 2,
          ward: 0,
          stamina_regen: 0,
          plunder: 0,
          antidote: 0,
        },
      },
    ] as never);
    useAccountStore.setState({ account: { address: scenario.player } as never });
    tiles.current = [
      {
        occupierType: TileOccupier.ExplorerKnightT1,
        occupierId: Number(RIVAL_DEEP_ARMY),
        hexCoords: { col: rivalAt.col, row: rivalAt.row },
      },
    ];
    const attack = vi.fn(() => Promise.resolve({ transaction_hash: "0x1" }));

    useUIStore.getState().selectOnMap({ kind: "hex", hex: { col: rivalAt.col, row: rivalAt.row } });
    act(() =>
      root.render(
        <GameProvider
          value={{ store, systemCalls: { attack_explorer_vs_explorer: attack } } as unknown as GameClientSetup}
          account={{ address: scenario.player, account: { address: scenario.player } } as never}
        >
          <SelectionHost realm={realm} />
        </GameProvider>,
      ),
    );
    expect(host.querySelector("[data-kit-sheet]")?.getAttribute("aria-label")).toBe("1,000 Knights");
    expect(headOf(host.querySelector("[data-kit-sheet]")!)).toBe(`1,000 Knights · ${words.armyInspect.relation.enemy}`);
    expect(host.querySelector("[data-army-owner]")).not.toBeNull();
    expect(host.querySelector("[data-oath-effects]")?.textContent).toContain(words.pickEffect.battleDamageDealt);
    expect(host.querySelector("[data-army-relics]")).not.toBeNull();
    expect(orders(host)).toEqual([]);

    act(() =>
      useUIStore
        .getState()
        .selectOnMap({ kind: "army", entityId: SPIRE_ARMY, tile: { col: rivalAt.col, row: rivalAt.row } }),
    );
    const fightSides = host.querySelectorAll("[data-kit-sheet] [data-fight-side]");
    expect(fightSides).toHaveLength(2);
    expect(host.querySelector("[data-kit-sheet] [data-fight-outcome]")?.textContent).toBe(words.fight.armyHolds);
    const pressNamed = (name: string) =>
      act(() => host.querySelector<HTMLButtonElement>(`[data-kit-sheet] button[aria-label="${name}"]`)!.click());
    expect(host.querySelector("[data-army-relics]")).toBeNull();
    pressNamed(words.unitDetails.oaths);
    expect(host.querySelector("[data-oath-effects]")?.textContent).toContain(words.pickEffect.battleDamageDealt);
    expect(host.querySelector("[data-army-relics]")).not.toBeNull();
    const other = RIVAL_DEEP_ARMY + 1n;
    const otherAt = { col: rivalAt.col - 1, row: rivalAt.row };
    const models = ["ExplorerTroops", "ArmyDay", "ArmyProgress", "DeepArmy"] as const;
    const onTile = (tile: { col: number; row: number }) =>
      act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: SPIRE_ARMY, tile }));
    act(() =>
      store.applyFacts([
        ...models.map((model, at) => ({
          model,
          key: `0xdac${at}`,
          value: { ...store.require(model, { game_id: 1, explorer_id: RIVAL_DEEP_ARMY }), explorer_id: other },
        })),
        { model: "TileOccupancy", key: "0xdac9", value: { ...rivalAt, ...otherAt, entity_id: other } },
      ] as never),
    );
    tiles.current = [...tiles.current, { ...tiles.current[0]!, occupierId: Number(other), hexCoords: otherAt }];
    onTile(otherAt);
    expect(host.querySelectorAll("[data-kit-sheet] [data-fight-side]")).toHaveLength(2);
    expect(host.querySelector("[data-army-relics]")).toBeNull();
    onTile({ col: rivalAt.col, row: rivalAt.row });
    expect(host.querySelector("[data-army-relics]")).not.toBeNull();
    pressNamed(words.close);
    expect(host.querySelector("[data-army-relics]")).toBeNull();
    const attackBtn = buttonSeen(host, words.attack)!;
    expect(attackBtn.disabled).toBe(false);
    expect(host.querySelector("[data-held-item=StaminaRefill][data-held-item-press=use]")).toBeNull();
    expect(host.querySelector('button[aria-label="Delete"]')).toBeNull();
    await act(async () => attackBtn.click());
    expect(attack).toHaveBeenCalledWith(
      expect.objectContaining({
        aggressor_id: SPIRE_ARMY,
        defender_id: Number(RIVAL_DEEP_ARMY),
        steal_resources: [],
      }),
    );

    const ownProgress = store.require("ArmyProgress", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
    act(() =>
      store.applyFacts([
        {
          model: "ArmyProgress",
          key: store.wireKeyOf("ArmyProgress", ownProgress)!,
          value: { ...ownProgress, oath_pick: 1 },
        },
      ] as never),
    );
    expect(host.textContent).toContain(words.attackRefusal["answer-oath-first"]);
    expect(buttonSeen(host, words.attack)?.disabled ?? true).toBe(true);

    const rivalHome = store.require("ExplorerTroops", { game_id: 1, explorer_id: RIVAL_DEEP_ARMY }).owner;
    const rivalAspect = store.require("HomeAspect", { game_id: 1, home: rivalHome });
    const playerAspect = store.require("HomeAspect", { game_id: 1, home: 7n });
    act(() =>
      store.applyFacts([
        {
          model: "HomeAspect",
          key: store.wireKeyOf("HomeAspect", rivalAspect)!,
          value: { ...rivalAspect, aspect: playerAspect.aspect },
        },
      ] as never),
    );
    expect(headOf(host.querySelector("[data-kit-sheet]")!)).toBe(`1,000 Knights · ${words.armyInspect.relation.ally}`);
    expect(host.querySelectorAll("[data-kit-sheet] [data-fight-side]")).toHaveLength(0);
    expect(orders(host)).toEqual([]);
  });

  it("opens an enemy army read-only when Battle is disabled", () => {
    const { store } = campBeside();
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    const rules = store.require("SliceRules", { game_id: 1 });
    store.applyFacts([
      {
        model: "SliceRules",
        key: store.wireKeyOf("SliceRules", rules)!,
        value: { ...rules, command_mask: rules.command_mask & ~BigInt(nativeCommandBits.Battle) },
      },
      { model: "HomeAspect", key: "0xa701", value: { game_id: 1, home: 7n, aspect: 1 } },
      { model: "HomeAspect", key: "0xa901", value: { game_id: 1, home: 9n, aspect: 2 } },
    ] as never);
    otherArmyAt(store, 512, 3584);
    useAccountStore.setState({ account: { address: "0x111" } as never });
    tiles.current = [
      { occupierType: TileOccupier.ExplorerKnightT1, occupierId: 301, hexCoords: { col: 512, row: 3584 } },
    ];
    useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: { col: 512, row: 3584 } });
    act(() =>
      root.render(
        <GameProvider
          value={{ store, systemCalls: {} } as unknown as GameClientSetup}
          account={{ address: "0x111", account: { address: "0x111" } } as never}
        >
          <SelectionHost realm={realm} />
        </GameProvider>,
      ),
    );
    const sheet = host.querySelector("[data-kit-sheet]")!;
    expect(sheet.getAttribute("aria-label")).toBe("300 Knights");
    expect(headOf(sheet)).toBe(`300 Knights · ${words.armyInspect.relation.enemy}`);
    expect(sheet.querySelectorAll("[data-fight-side]")).toHaveLength(0);
    expect(orders(sheet)).toEqual([]);
  });

  it("omits side relation chips and actions when spectating with no player account", () => {
    const { store } = campBeside();
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    seedOtherArmyFacts(store, 512, 3584, false);
    useAccountStore.setState({ account: null });
    useUIStore.setState({ isSpectating: true });
    tiles.current = [
      { occupierType: TileOccupier.ExplorerKnightT1, occupierId: 301, hexCoords: { col: 512, row: 3584 } },
    ];
    useUIStore.getState().selectOnMap({ kind: "hex", hex: { col: 512, row: 3584 } });

    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: null } as never}>
          <SelectionHost realm={realm} />
        </GameProvider>,
      ),
    );

    const sheet = host.querySelector("[data-kit-sheet]")!;
    expect(sheet.getAttribute("aria-label")).toBe("300 Knights");
    expect(headOf(sheet)).toBe("300 Knights");
    expect(sheet.querySelector("[data-army-owner]")).not.toBeNull();
    expect(orders(sheet)).toEqual([]);
    expect(buttonSeen(sheet, words.attack)).toBeUndefined();
  });
});
