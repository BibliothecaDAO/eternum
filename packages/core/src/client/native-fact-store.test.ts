import { BuildingType, RESOURCE_PRECISION_BIGINT, TroopType } from "@bibliothecadao/types";
import { nativeOathConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { gameRegistryRow } from "../test-support/game-registry";
import { StaminaManager } from "../managers/stamina-manager";
import { configManager } from "../managers/config-manager";
import {
  armyCap,
  musterStamina,
  realmSlotKey,
  resolveExplorerTroops,
  troopSlots,
  troopStaminaLimits,
} from "../managers/troop-stamina";
import { setBuildingCount } from "../utils/packed-data";
import { liveHomeArmies } from "../utils/expeditions";
import { oathBit, oathStaminaBonus } from "../utils/oaths";
import { afterEach, describe, expect, it, vi } from "vitest";
import rowFixture from "../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { GameSyncFact } from "../sync/game-sync-types";
import { NativeFactStore } from "./native-fact-store";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import blitzRelease from "../../../../contracts/l3/world-native/schema/blitz-release-definition.json";
import { GAME_FAMILIES } from "../../../../config/source/common/native-preset-modes";
import { setBlockTimestampSource } from "../utils/timestamp";

afterEach(() => {
  setBlockTimestampSource(null);
  vi.restoreAllMocks();
});

const explorer = { ...rowFixture.expected.key, ...rowFixture.expected.value };
const set = (key: string, model: string, value: Record<string, unknown>): GameSyncFact => ({ model, key, value });
const remove = (key: string, model: string): GameSyncFact => ({ model, key, value: null });
const balance = (entity: number, amount: string, game = 1) => ({
  game_id: game,
  entity_id: entity,
  resource_type: 1,
  balance: amount,
});
const barracks = (count: number) => {
  const [packed_counts_1, packed_counts_2, packed_counts_3] = setBuildingCount(
    BuildingType.ResourceKnightT1,
    [0n, 0n, 0n],
    count,
  ).map(String);
  return set("0x7b", "StructureBuildings", {
    game_id: 1,
    entity_id: 7,
    packed_counts_1,
    packed_counts_2,
    packed_counts_3,
    population: { current: 0, max: 0 },
  });
};
const structure = (owner: string, game = 1) => ({
  game_id: game,
  entity_id: 7,
  owner,
  base: {
    category: 1,
    level: 0,
    created_at: "0x1",
    troop_max_guard_count: 0,
    troop_max_explorer_count: 0,
    starting_troops_granted: false,
  },
  resources_packed: "0x0",
  metadata: {
    realm_id: 1,
    village_realm: 0,
    mine_kind: 0,
    deepest_depth: 0,
    has_wonder: false,
    order: 0,
  },
});

describe("native fact store", () => {
  it("reads a region's revealed tiles alone, as tiles are revealed, moved out and removed", () => {
    const store = new NativeFactStore();
    const tile = (col: number, row: number, game = 1) => ({ game_id: game, alt: false, col, row, data: "0" });
    const inRegion = (col: number, row: number) =>
      [...store.revealedInRegion(1, 10, { col, row })].map((found) => [found.col, found.row]);
    store.applyFacts([set("0xa1", "TileOpt", tile(3, 4)), set("0xa2", "TileOpt", tile(13, 4))]);
    expect(inRegion(0, 0)).toEqual([[3, 4]]);
    store.applyFacts([
      set("0xa3", "TileOpt", tile(9, 9)),
      set("0xa4", "TileOpt", tile(5, 5, 2)),
      remove("0xa1", "TileOpt"),
    ]);
    expect(inRegion(0, 0)).toEqual([[9, 9]]);
    expect(inRegion(1, 0)).toEqual([[13, 4]]);
    expect(inRegion(5, 5)).toEqual([]);
  });

  it("reads a region's sites alone, as sites are placed and removed", () => {
    const store = new NativeFactStore();
    const site = (entity_id: number, col: number, row: number) => ({
      game_id: 1,
      entity_id,
      category: 1,
      initial_guard_count: "1",
      alt: false,
      col,
      row,
      clear: null,
    });
    const inRegion = (col: number, row: number) =>
      [...store.sitesInRegion(1, 10, { col, row })].map(({ entity_id }) => entity_id);
    store.applyFacts([set("0xa1", "ExpeditionSite", site(4, 3, 4)), set("0xa2", "ExpeditionSite", site(5, 13, 4))]);
    expect(inRegion(0, 0)).toEqual([4n]);
    expect(inRegion(1, 0)).toEqual([5n]);
    store.applyFacts([remove("0xa1", "ExpeditionSite")]);
    expect(inRegion(0, 0)).toEqual([]);
  });

  it("reads a tile's sites alone, on its layer, as sites are placed, moved and removed", () => {
    const store = new NativeFactStore();
    const site = (entity: number, col: number, row: number, alt = false, game = 1) => ({
      game_id: game,
      entity_id: entity,
      category: 1,
      initial_guard_count: "1",
      alt,
      col,
      row,
      clear: null,
    });
    const at = (col: number, row: number, alt = false) =>
      [...store.sitesAt(1, col, row, alt)].map((found) => Number(found.entity_id));
    store.applyFacts([
      set("0xb1", "ExpeditionSite", site(41, 3, 4)),
      set("0xb2", "ExpeditionSite", site(42, 3, 4, true)),
    ]);
    expect(at(3, 4)).toEqual([41]);
    expect(at(3, 4, true)).toEqual([42]);
    store.applyFacts([
      set("0xb1", "ExpeditionSite", site(41, 5, 4)),
      set("0xb3", "ExpeditionSite", site(43, 3, 4, false, 2)),
      remove("0xb2", "ExpeditionSite"),
    ]);
    expect(at(3, 4)).toEqual([]);
    expect(at(5, 4)).toEqual([41]);
    expect(at(3, 4, true)).toEqual([]);
  });

  it("normalizes tuple wire keys through writes, retention and deletion", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      set("0x01:7:0x01", "ResourceBalance", balance(7, "12")),
      set("1:8:1", "ResourceBalance", balance(8, "20")),
      set("1:7:1", "ResourceWeight", { game_id: 1, entity_id: 7, capacity: "0", weight: "0" }),
    ]);
    store.applyFacts(
      [set("1:0x07:1", "ResourceBalance", balance(7, "30"))],
      new Map([["ResourceBalance", new Set(["0x1:0x7:0x1"])]]),
    );
    expect([...store.rows("ResourceBalance")].map((row) => row.balance)).toEqual([30n]);
    store.applyFacts([remove("0x1:7:1", "ResourceBalance")]);
    expect([...store.rows("ResourceBalance")]).toEqual([]);
    expect([...store.rows("ResourceWeight")]).toHaveLength(1);
  });

  it("refuses malformed tuple wire keys without applying partial facts", () => {
    const store = new NativeFactStore();
    for (const key of ["", ":1", "1:", "1::2", "1:-1", `1:${1n << 252n}`, "1:nope"])
      expect(() =>
        store.applyFacts([set("1:7:1", "ResourceBalance", balance(7, "12")), remove(key, "ResourceBalance")]),
      ).toThrow();
    expect([...store.rows("ResourceBalance")]).toEqual([]);
  });

  it("indexes entity ids at the contract's cap exactly without conflating adjacent values", () => {
    const store = new NativeFactStore();
    const home = BigInt(Number.MAX_SAFE_INTEGER) - 1n;
    const army = home + 1n;
    store.applyFacts([
      set("0x1", "ExplorerTroops", { ...explorer, explorer_id: army, owner: home }),
      set("0x2", "TileOccupancy", {
        game_id: 1,
        alt: false,
        col: 12,
        row: 13,
        category: 15,
        is_structure: false,
        entity_id: army,
      }),
    ]);
    expect([...store.armiesAtHome(1, home)].map((row) => row.explorer_id)).toEqual([army]);
    expect([...store.armiesAtHome(1, home + 1n)]).toEqual([]);
    expect(store.entityOccupancy(1, army)?.entity_id).toBe(army);
    expect(store.entityOccupancy(1, army - 1n)).toBeUndefined();
  });

  it("refuses an entity id past the contract's cap at decode, so no reader ever sees one", () => {
    const store = new NativeFactStore();
    const past = BigInt(Number.MAX_SAFE_INTEGER) + 1n;
    for (const value of [
      { ...explorer, explorer_id: past },
      { ...explorer, owner: past },
      { ...explorer, owner: past.toString() },
    ])
      expect(() => store.applyFacts([set("0x1", "ExplorerTroops", value)])).toThrow("Entity id out of range");
    expect(() => store.applyFacts([set("0x2", "Structure", { ...structure("0x1"), entity_id: past })])).toThrow(
      "Entity id out of range",
    );
    expect(() =>
      store.applyFacts([
        set("0x3", "Structure", {
          ...structure("0x1"),
          metadata: { ...structure("0x1").metadata, village_realm: past },
        }),
      ]),
    ).toThrow("Entity id out of range");
    store.applyFacts([set("0x8", "ResourceBalance", balance(7, "1"))]);
    expect(() => store.get("ResourceBalance", { game_id: 1, entity_id: past, resource_type: 1 })).toThrow(
      "Entity id out of range",
    );
    expect([...store.rows("ExplorerTroops")]).toEqual([]);
    expect([...store.rows("Structure")]).toEqual([]);
  });

  it("isolates readers: one that throws is reported and every other still sees the write", () => {
    const store = new NativeFactStore();
    const reported = vi.spyOn(console, "error").mockImplementation(() => {});
    const seen: string[] = [];
    store.subscribe(() => seen.push("before"));
    store.subscribe(() => {
      throw new Error("scene broke on a row");
    });
    store.subscribe(() => seen.push("after"));
    store.subscribeEvents(() => {
      throw new Error("toast broke on an event");
    });
    store.subscribeEvents(() => seen.push("event"));

    store.applyFacts([set("0x8", "ResourceBalance", balance(7, "1"))]);
    store.applyEvent({ model: "StoryEvent", key: "0x1", value: { value: "story" } });

    expect(seen).toEqual(["before", "after", "event"]);
    expect(store.get("ResourceBalance", { game_id: 1, entity_id: 7, resource_type: 1 })?.balance).toBe(1n);
    expect(reported).toHaveBeenCalledTimes(2);
    expect(String(reported.mock.calls[0])).toContain("scene broke on a row");
  });

  it("decodes tagged stamina and refuses ambiguous or unknown sources", () => {
    const store = new NativeFactStore();
    for (const stamina of [{ Slot: 0 }, { Inline: { amount: "12", settled_at: "4", remainder: 0 } }]) {
      store.applyFacts([set("0x7", "ExplorerTroops", { ...explorer, troops: { ...explorer.troops, stamina } })]);
      const row = store.require("ExplorerTroops", { game_id: 1, explorer_id: 7 });
      if ("Inline" in stamina) expect(resolveExplorerTroops(store, row)?.stamina.amount).toBe(12n);
      else expect(row.troops.stamina).toEqual({ Slot: 0 });
    }
    for (const stamina of [
      { Slot: 0, Inline: { amount: "1", settled_at: "1", remainder: 0 } },
      { Unknown: 0 },
      { Inline: { amount: "1" } },
    ])
      expect(() =>
        store.applyFacts([set("0x7", "ExplorerTroops", { ...explorer, troops: { ...explorer.troops, stamina } })]),
      ).toThrow();
  });

  it("keeps home and position indexes atomic through movement, reassignment and death", () => {
    const store = new NativeFactStore();
    const tile = (col: number) => ({
      game_id: 1,
      alt: false,
      col,
      row: 34,
      entity_id: 7,
      category: 15,
      is_structure: false,
    });
    store.applyFacts([set("0x7", "ExplorerTroops", explorer), set("0x10", "TileOccupancy", tile(12))]);
    const owner = Number(explorer.owner);
    expect([...store.armiesAtHome(1, owner)]).toHaveLength(1);
    store.subscribe(() => {
      const army = store.get("ExplorerTroops", { game_id: 1, explorer_id: 7 });
      expect(store.entityOccupancy(1, 7)?.col).toBe(army ? 13 : undefined);
      expect([...store.armiesAtHome(1, owner)]).toEqual([]);
      expect([...store.armiesAtHome(1, 99)]).toHaveLength(army ? 1 : 0);
    });
    store.applyFacts([
      remove("0x10", "TileOccupancy"),
      set("0x11", "TileOccupancy", tile(13)),
      set("0x7", "ExplorerTroops", { ...explorer, owner: 99 }),
    ]);
    store.applyFacts([remove("0x7", "ExplorerTroops"), remove("0x11", "TileOccupancy")]);
  });

  it("keeps both spire layers and reservations by tile without entity positions", () => {
    const store = new NativeFactStore();
    const tile = { game_id: 1, col: 12, row: 34, entity_id: 8, category: 35, is_structure: true };
    store.applyFacts([
      set("0x10", "TileOccupancy", { ...tile, alt: false }),
      set("0x11", "TileOccupancy", { ...tile, alt: true }),
      set("0x12", "TileOccupancy", { ...tile, alt: false, col: 13, entity_id: 0, category: 39 }),
    ]);
    for (const alt of [false, true])
      expect(store.require("TileOccupancy", { game_id: 1, alt, col: 12, row: 34 }).entity_id).toBe(8n);
    expect(store.entityOccupancy(1, 8)).toBeUndefined();
    expect(store.entityOccupancy(1, 0)).toBeUndefined();
    store.applyFacts([set("0x12", "TileOccupancy", { ...tile, alt: false, col: 13, entity_id: 9, category: 9 })]);
    expect(store.entityOccupancy(1, 9)?.col).toBe(13);
    expect(store.entityOccupancy(1, 0)).toBeUndefined();
  });

  it("preserves absent map overrides and validates present overrides atomically", () => {
    const store = new NativeFactStore();
    const overrides: NativeRows["GameOverrides"] = {
      game_id: 1,
      registration_start: 100,
      biome_climate: {
        elevation_scale_bps: 10000,
        moisture_scale_bps: 10000,
        elevation_bias_bps: 0,
        moisture_bias_bps: 0,
        elevation_seed: 1,
        moisture_seed: 2,
      },
      map: null,
      map_center_offset: 42,
    };
    store.applyFacts([set("0x1", "GameOverrides", overrides)]);
    expect(store.require("GameOverrides", { game_id: 1 }).map).toBeNull();
    const map: NonNullable<NativeRows["GameOverrides"]["map"]> = {
      shards_mines_win_probability: 0,
      shards_mines_fail_probability: 1,
      camp_win_probability: 1,
      camp_fail_probability: 0,
      hyps_win_prob: 0,
      hyps_fail_prob: 1,
      hyps_fail_prob_increase_p_hex: 0,
      hyps_fail_prob_increase_p_fnd: 0,
      relic_discovery_interval_sec: 60000,
      relic_hex_dist_from_center: 10,
    };
    store.applyFacts([set("0x1", "GameOverrides", { ...overrides, map })]);
    const stored = store.require("GameOverrides", { game_id: 1 });
    expect(stored.map).toEqual(map);
    expect(Object.isFrozen(stored.map)).toBe(true);
    expect(() => store.applyFacts([set("0x1", "GameOverrides", { ...overrides, map: {} })])).toThrow(
      "Unexpected fields in GameOverrides.map",
    );
    expect(store.require("GameOverrides", { game_id: 1 })).toBe(stored);
    expect(() => store.applyFacts([set("0x1", "GameOverrides", { ...overrides, map: undefined })])).toThrow(
      "Invalid row in GameOverrides.map",
    );
  });

  it("indexes native keys by game and rejects reserved games", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x1", "ResourceBalance", { game_id: 2, entity_id: 4, resource_type: 1, balance: "300" })]);
    expect(store.get("ResourceBalance", { game_id: 2, entity_id: 4, resource_type: 1 })?.balance).toBe(300n);
    expect([...store.inGame("ResourceBalance", 2)]).toHaveLength(1);
    expect([...store.inGame("ResourceBalance", 1)]).toHaveLength(0);
    expect(() =>
      store.applyFacts([set("0x2", "ResourceBalance", { game_id: 0, entity_id: 4, resource_type: 1, balance: "300" })]),
    ).toThrow("Reserved game id");
    store.applyFacts([remove("0x1", "ResourceBalance")]);
    expect([...store.inGame("ResourceBalance", 2)]).toHaveLength(0);
  });

  it("reads the generated explorer fixture as immutable typed facts", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x7", "ExplorerTroops", explorer)]);
    const row = store.get("ExplorerTroops", { game_id: 1, explorer_id: 7 })!;
    expect(row.troops.category).toBe("Knight");
    expect(row.troops.count).toBe(0n);
    expect(row).not.toHaveProperty("coord");
    expect(Object.isFrozen(row)).toBe(true);
    expect(Object.isFrozen(row.troops)).toBe(true);
  });

  it("publishes one atomic transaction across models and maintains native-key indexes", () => {
    const store = new NativeFactStore();
    const seen: number[] = [];
    store.subscribe((changes) => {
      seen.push(changes.length);
      expect(store.get("ExplorerTroops", { game_id: 1, explorer_id: 7 })).toBeDefined();
      expect(store.get("ResourceBalance", { game_id: 1, entity_id: 7, resource_type: 1 })?.balance).toBe(
        9007199254740993n,
      );
    });
    store.applyFacts([
      set("0x7", "ExplorerTroops", explorer),
      set("0x8", "ResourceBalance", balance(7, "9007199254740993")),
    ]);
    expect(seen).toEqual([2]);
    expect([...store.inGame("ResourceBalance", 1)]).toHaveLength(1);
    expect([...store.inGame("ResourceBalance", 2)]).toEqual([]);
    expect([...store.rows("ResourceBalance")]).toHaveLength(1);
  });

  it("rejects an entire transaction before changing rows or notifying readers", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x8", "ResourceBalance", balance(7, "12"))]);
    let notified = false;
    store.subscribe(() => {
      notified = true;
    });
    expect(() =>
      store.applyFacts([
        set("0x8", "ResourceBalance", balance(7, "100")),
        set("0x7", "ExplorerTroops", { ...explorer, troops: { ...explorer.troops, category: "Unknown" } }),
      ]),
    ).toThrow("Invalid enum");
    expect(store.get("ResourceBalance", { game_id: 1, entity_id: 7, resource_type: 1 })?.balance).toBe(12n);
    expect([...store.rows("ExplorerTroops")]).toEqual([]);
    expect(notified).toBe(false);
  });

  it("coalesces updates and removals while preserving the previous committed row", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x8", "ResourceBalance", balance(7, "12"))]);
    const changes: unknown[] = [];
    store.subscribe((batch) => changes.push(...batch));
    store.applyFacts([
      set("0x8", "ResourceBalance", balance(7, "100")),
      remove("0x08", "ResourceBalance"),
      set("0x8", "ResourceBalance", balance(7, "200")),
    ]);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ previous: { balance: 12n }, current: { balance: 200n } });
    store.applyFacts([remove("0x8", "ResourceBalance")]);
    expect([...store.rows("ResourceBalance")]).toEqual([]);
    expect([...store.inGame("ResourceBalance", 1)]).toEqual([]);
  });

  it("deleting one model retains other models at the same wire id", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      set("0x7", "ExplorerTroops", explorer),
      set("0x7", "ResourceWeight", { game_id: 1, entity_id: 7, capacity: "0", weight: "0" }),
    ]);
    store.applyFacts([remove("0x7", "ExplorerTroops")]);
    expect([...store.rows("ExplorerTroops")]).toEqual([]);
    expect([...store.rows("ResourceWeight")]).toHaveLength(1);
  });

  it("replaces the retained models in one write and leaves every other model alone", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      set("0x8", "ResourceBalance", balance(7, "1")),
      set("0x9", "ResourceBalance", balance(8, "2")),
      set("0x7", "ExplorerTroops", explorer),
    ]);
    const writes: number[] = [];
    store.subscribe((changes) => writes.push(changes.length));
    store.applyFacts(
      [set("0x9", "ResourceBalance", balance(8, "3"))],
      new Map([["ResourceBalance", new Set(["0x9"])]]),
    );
    expect(writes).toEqual([2]);
    expect([...store.rows("ResourceBalance")].map((row) => row.balance)).toEqual([3n]);
    expect([...store.rows("ExplorerTroops")]).toHaveLength(1);
  });

  it("treats a redelivered row as no change", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x7", "ExplorerTroops", explorer)]);
    let calls = 0;
    store.subscribe(() => calls++);
    store.applyFacts([set("0x7", "ExplorerTroops", { ...explorer })]);
    expect(calls).toBe(0);
  });

  it("rejects malformed numbers, keys, missing fields and unknown models", () => {
    const store = new NativeFactStore();
    for (const value of [-1, Number.MAX_SAFE_INTEGER + 1, "-1", "", true, (1n << 128n).toString()])
      expect(() => store.applyFacts([set("0x8", "ResourceBalance", { ...balance(7, "1"), balance: value })])).toThrow();
    expect(() => store.applyFacts([set("0x8", "ResourceBalance", { game_id: 1 })])).toThrow();
    expect(() => store.applyFacts([set("0x8", "ResourceBalance", { ...balance(7, "1"), extra: 1 })])).toThrow();
    expect(() => store.applyFacts([set("0x8", "Missing", balance(7, "1"))])).toThrow("Unknown native fact");
    expect([...store.rows("ResourceBalance")]).toEqual([]);
  });

  it("detects conflicting wire identities and keeps games separate", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      set("0x8", "ResourceBalance", balance(7, "1", 1)),
      set("0x9", "ResourceBalance", balance(7, "2", 2)),
    ]);
    expect([...store.inGame("ResourceBalance", 1)][0].balance).toBe(1n);
    expect([...store.inGame("ResourceBalance", 2)][0].balance).toBe(2n);
    expect(() => store.applyFacts([set("0x8", "ResourceBalance", balance(7, "3", 2))])).toThrow(
      "Conflicting native keys",
    );
    expect(() => store.applyFacts([set("0xa", "ResourceBalance", balance(7, "3", 1))])).toThrow(
      "Conflicting native keys",
    );
  });

  it("keeps event delivery ephemeral and allows subscribers to detach", () => {
    const store = new NativeFactStore();
    let calls = 0;
    const detach = store.subscribe(() => calls++);
    store.applyEvent({ model: "StoryEvent", key: "0x1", value: { value: "story" } });
    expect(calls).toBe(0);
    store.applyFacts([set("0x8", "ResourceBalance", balance(7, "1"))]);
    detach();
    store.applyFacts([set("0x8", "ResourceBalance", balance(7, "2"))]);
    expect(calls).toBe(1);
  });

  it("updates the ownership index atomically when a structure changes hands", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x7", "Structure", structure("0x123"))]);
    let current: NativeRows["Structure"][] = [];
    store.subscribe(() => {
      expect([...store.structuresOwnedBy(1, 0x123n)]).toEqual([]);
      current = [...store.structuresOwnedBy(1, 0x456n)];
    });
    store.applyFacts([set("0x7", "Structure", structure("0x456"))]);
    expect(current).toHaveLength(1);
    expect(current[0].owner).toBe(0x456n);
  });
});

describe("declared fact absence", () => {
  it("synthesizes a declared zero without storing it and refuses an undeclared absence", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 0 })]);
    const guardKey = { game_id: 1, structure_id: 7, slot: 1 };
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    store.applyFacts([set("0x7", "Structure", structure("0x111"))]);
    expect(store.requireOrAbsent("Guard", guardKey).known?.troops.count).toBe(0n);
    expect([...store.rows("Guard")]).toEqual([]);
    expect(store.requireOrAbsent("GameRegistry", { game_id: 1 }).unknown).toContain("UNDECLARED_ABSENCE");
  });

  it("waits for the last snapshot page, requires the parent, and forgets zero after parent deletion", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 0 })]);
    let complete = false;
    const update = () => store.setSnapshot({ gameId: 1, complete, actor: null, timestamp: 350 });
    update();
    const key = { game_id: 1, entity_id: 7 };
    const guardKey = { game_id: 1, structure_id: 7, slot: 1 };
    store.applyFacts([set("0x7", "Structure", structure("0x111"))]);
    expect(store.requireOrAbsent("Guard", guardKey).unknown).toContain("INCOMPLETE_SNAPSHOT");
    complete = true;
    update();
    const guard = store.requireOrAbsent("Guard", guardKey);
    expect(guard.known?.troops.count).toBe(0n);
    expect(guard.known?.destroyed_tick).toBe(0);
    expect(store.requireOrAbsent("Guard", { ...guardKey, structure_id: 8 }).unknown).toContain("UNKNOWN_PARENT");
    // A remote production row does not prove the presence of its resource owner.
    expect(store.requireOrAbsent("ResourceBalance", { ...key, resource_type: 1 }).unknown).toContain("UNKNOWN_PARENT");
    store.applyFacts([remove("0x7", "Structure")]);
    expect(store.requireOrAbsent("Guard", guardKey).unknown).toContain("UNKNOWN_PARENT");
  });
  it("uses the declared resource and settlement parents", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 0 })]);
    store.setSnapshot({ gameId: 1, complete: true, actor: null, timestamp: 350 });
    const entity = { game_id: 1, entity_id: 7 };
    const resource = { ...entity, resource_type: 2 };
    store.applyFacts([
      set("0x1", "ResourceWeight", { ...entity, capacity: "100", weight: "0" }),
      set("0x3", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
    ]);
    expect(store.requireOrAbsent("ResourceBalance", resource).known?.balance).toBe(0n);
    expect(store.requireOrAbsent("ResourceProduction", resource).known).toMatchObject({
      remainder: 0,

      building_count: 0,
      production_rate: 0n,
      output_amount_left: 0n,
      last_settled_at: 0,
    });
    expect(store.requireOrAbsent("SettlementProgress", { game_id: 1 }).known).toEqual({
      game_id: 1,
      registered: 0,
      realm_count: 0,
    });
    store.applyFacts([set("0x4", "ResourceBalance", { ...resource, balance: "19" })]);
    expect(store.requireOrAbsent("ResourceBalance", resource).known?.balance).toBe(19n);
    store.applyFacts([remove("0x4", "ResourceBalance")]);
    expect(store.requireOrAbsent("ResourceBalance", resource).known?.balance).toBe(0n);
  });

  it("never invents a discovery counter for an unobserved Frontier day", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 0 })]);
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    // Seed 1 opens with a 3-unit day: day 0 is [100, 400), so t=350 is on day 0.
    store.applyFacts([
      set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 }),
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow()),
    ]);
    setBlockTimestampSource(() => 350);
    store.applyFacts([set("0x7", "Structure", structure("0x111"))]);
    const army = {
      ...explorer,
      game_id: 1,
      explorer_id: 7n,
      owner: 7n,
      troops: { ...explorer.troops, stamina: { Slot: 0 } },
    } as unknown as NativeRows["ExplorerTroops"];
    const slot = realmSlotKey(army, 0);
    expect(store.requireOrAbsent("RealmSlot", slot)).toEqual({ unused: true });
    expect(resolveExplorerTroops(new NativeFactStore(), army)).toBeUndefined();
    expect(resolveExplorerTroops(store, { ...army, owner: 8n })).toBeUndefined();
    store.applyFacts([set("0x73", "ArmyDay", { game_id: 1, explorer_id: army.explorer_id, day: 0 })]);
    expect(() => resolveExplorerTroops(store, army)).toThrow("unused");
    const occupied = {
      ...slot,
      explorer_id: army.explorer_id,
      stamina: { amount: "7", settled_at: "17", remainder: 0 },
      day: 0,
      refills: 0,
      oaths: 0,
    };
    store.applyFacts([set("0x70", "RealmSlot", occupied)]);
    expect(resolveExplorerTroops(store, army)).toBeUndefined();
    store.applyFacts([
      set("0x70", "RealmSlot", occupied),
      set("0x72", "ArmyProgress", {
        game_id: 1,
        explorer_id: army.explorer_id,
        logistics: 0,
        oath_slots: 1,
        oaths: 0,
        oath_pick: 0,
      }),
      set("0x75", "ArmyStamina", { game_id: 1, explorer_id: army.explorer_id, level: 6 }),
    ]);
    store.applyFacts([
      set("0x74", "TileOccupancy", {
        game_id: 1,
        alt: false,
        col: 5,
        row: 5,
        entity_id: army.explorer_id,
        category: 15,
        is_structure: false,
      }),
      set("0x75", "ArmyRelicEffect", {
        game_id: 1,
        explorer_id: army.explorer_id,
        kind: "StaminaRegen",
        rank: 0,
        expires_at: "0",
      }),
    ]);
    expect(resolveExplorerTroops(store, army)?.stamina).toEqual({ amount: 7n, settled_at: 17, remainder: 0 });
    expect(resolveExplorerTroops(store, army)?.staminaMax).toBe(
      Number(release.definition.rules.troop_stamina_config.stamina_knight_max) + 60,
    );
    expect(resolveExplorerTroops(store, army)?.boosts).toEqual(army.troops.boosts);
    store.applyFacts([set("0x70", "RealmSlot", { ...occupied, explorer_id: army.explorer_id + 1n })]);
    expect(() => resolveExplorerTroops(store, army)).toThrow("occupant mismatch");
    store.applyFacts([remove("0x70", "RealmSlot"), set("0x72", "ExplorerTroops", army)]);
    store.applyFacts([
      set("0x71", "ExpeditionDiscovery", {
        game_id: 1,
        structure_id: 7,
        epoch: "0",
        ruin_cleared: true,
      }),
    ]);
    const counter = { game_id: 1, structure_id: 7, epoch: 0n };
    expect(store.requireOrAbsent("ExpeditionDiscovery", counter).known?.ruin_cleared).toBe(true);

    expect(store.requireOrAbsent("RealmSlot", { ...slot, structure_id: 8 }).unknown).toContain(
      "OUTSIDE_SNAPSHOT_SCOPE",
    );
    store.setSnapshot({ gameId: 1, complete: false, actor: "0x111", timestamp: 350 });
    expect(store.requireOrAbsent("RealmSlot", slot).unknown).toContain("INCOMPLETE_SNAPSHOT");
    expect(resolveExplorerTroops(store, army)).toBeUndefined();
    store.applyFacts([set("0x72", "ExplorerTroops", army)]);
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
    expect(new StaminaManager(store, army.explorer_id).getStamina(17)).toBeUndefined();
    store.setSnapshot({ gameId: 1, complete: true, timestamp: 350 });
    expect(resolveExplorerTroops(store, army)).toBeUndefined();
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    expect(store.requireOrAbsent("ExpeditionDiscovery", counter).known?.ruin_cleared).toBe(true);
    for (const epoch of [1n, 2n])
      expect(store.requireOrAbsent("ExpeditionDiscovery", { ...counter, epoch }).unknown).toContain(
        "OUTSIDE_SNAPSHOT_SCOPE",
      );
  });
  it("reads each army's discovery streak after applying a replacement snapshot", () => {
    const store = new NativeFactStore();
    const first = { game_id: 1, explorer_id: 10n };
    const second = { game_id: 1, explorer_id: 11n };
    store.setSnapshot({ gameId: 1, complete: false, timestamp: 350 });
    store.applyFacts([
      set("0x71", "ArmyDiscovery", { ...first, empty_reveals: 7 }),
      set("0x72", "ArmyDiscovery", { ...second, empty_reveals: 1 }),
    ]);
    store.setSnapshot({ gameId: 1, complete: true, timestamp: 350 });
    expect(store.require("ArmyDiscovery", first).empty_reveals).toBe(7);
    expect(store.require("ArmyDiscovery", second).empty_reveals).toBe(1);
  });

  it("opens a Blitz troop's first slot before anything is built, and one more for each of its buildings: held, left with a bar, or never used", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      set("0x100", "SliceRules", { ...blitzRelease.definition.rules, game_id: 1, day_unit_seconds: 100 }),
      set("0x101", "ArmySlotRules", { ...blitzRelease.definition.troops.army_slots, game_id: 1 }),
    ]);
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    store.applyFacts([
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow({ family: GAME_FAMILIES.blitz })),
      set("0x7", "Structure", structure("0x111")),
    ]);
    setBlockTimestampSource(() => 350);
    const home = { game_id: 1, entity_id: 7 };
    const slot = (index: number, explorerId: number, amount: string) =>
      set(`0x8${index}`, "TroopSlot", {
        game_id: 1,
        structure_id: 7,
        category: 0,
        slot: index,
        explorer_id: explorerId,
        stamina: { amount, settled_at: "10", remainder: 0 },
      });

    expect(troopSlots(store, home, TroopType.Knight)).toEqual([{ slot: 0, explorerId: 0n, bar: null }]);
    store.applyFacts([barracks(2), slot(0, 70, "30"), slot(1, 0, "4")]);
    const slots = troopSlots(store, home, TroopType.Knight)!;
    expect(slots).toEqual([
      { slot: 0, explorerId: 70n, bar: { amount: 30n, settled_at: 10, remainder: 0 } },
      {
        slot: 1,
        explorerId: 0n,
        bar: { amount: 4n, settled_at: 10, remainder: 0 },
        effects: { until: 400, windows: [] },
      },
      { slot: 2, explorerId: 0n, bar: null },
    ]);
    expect(troopSlots(store, home, TroopType.Paladin)).toEqual([{ slot: 0, explorerId: 0n, bar: null }]);

    const rules = store.get("SliceRules", { game_id: 1 })!.troop_stamina_config;
    const knight = { category: TroopType.Knight, tier: "T1" } as const;
    const { staminaMax } = troopStaminaLimits(rules, knight.category, knight.tier);
    expect(musterStamina(slots[1], knight, 12, rules, 0, 1)).toEqual({
      amount: Math.min(4 + 2 * Number(rules.stamina_gain_per_tick), staminaMax),
      max: staminaMax,
    });
    expect(musterStamina(slots[2], knight, 12, rules, 0, 1)).toEqual({
      amount: Math.min(Number(rules.stamina_initial), staminaMax),
      max: staminaMax,
    });

    expect(armyCap(store, home)).toEqual({
      most: slots.length + 2 * blitzRelease.definition.troops.army_slots.first,
      inUse: 0,
    });
    store.applyFacts([barracks(9)]);
    expect(troopSlots(store, home, TroopType.Knight)).toHaveLength(blitzRelease.definition.troops.army_slots.most);

    store.setSnapshot({ gameId: 1, complete: false, actor: "0x111", timestamp: 350 });
    expect(troopSlots(store, home, TroopType.Knight)).toBeUndefined();
  });
  it("caps a Frontier Realm's armies of every kind together by its castle level, each kind's slots below the same cap", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 })]);
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    setBlockTimestampSource(() => 350);
    const army = (id: number, category: TroopType) => [
      set(`0x${id}`, "ExplorerTroops", {
        ...explorer,
        explorer_id: id,
        owner: 7,
        troops: { ...explorer.troops, category, count: String(100n * RESOURCE_PRECISION_BIGINT) },
      }),
      set(`0x${id}1`, "ArmyDay", { game_id: 1, explorer_id: id, day: "0" }),
      set(`0x${id}2`, "TileOccupancy", {
        game_id: 1,
        alt: false,
        col: id,
        row: 5,
        entity_id: id,
        category: 15,
        is_structure: false,
      }),
    ];
    store.applyFacts([
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow()),
      set("0x7", "Structure", structure("0x111")),
      barracks(3),
    ]);
    const home = { game_id: 1, entity_id: 7 };
    const limits = release.definition.rules.troop_limit_config;

    expect(armyCap(store, home)).toEqual({ most: limits.settlement_armies, inUse: 0 });
    expect(troopSlots(store, home, TroopType.Knight)).toHaveLength(limits.settlement_armies);
    expect(troopSlots(store, home, TroopType.Paladin)).toHaveLength(limits.settlement_armies);

    store.applyFacts([...army(70, TroopType.Knight), ...army(71, TroopType.Archer)]);
    expect(armyCap(store, home, 360)).toEqual({ most: limits.settlement_armies, inUse: 2 });

    const empire = structure("0x111");
    store.applyFacts([set("0x7", "Structure", { ...empire, base: { ...empire.base, level: 3 } })]);
    expect(armyCap(store, home, 360)).toEqual({ most: limits.empire_armies, inUse: 2 });
    expect(troopSlots(store, home, TroopType.Knight, 360)).toHaveLength(limits.empire_armies);
  });
  it("counts an army raised before slots were typed as holding its troop's slot of that number, and no other troop's", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      set("0x100", "SliceRules", { ...blitzRelease.definition.rules, game_id: 1, day_unit_seconds: 100 }),
      set("0x101", "ArmySlotRules", { ...blitzRelease.definition.troops.army_slots, game_id: 1 }),
    ]);
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    const bar = { amount: 30n, settled_at: 10, remainder: 0 };
    store.applyFacts([
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow({ family: GAME_FAMILIES.blitz })),
      set("0x7", "Structure", structure("0x111")),
      barracks(0),
      set("0x70", "ExplorerTroops", {
        ...explorer,
        explorer_id: 70,
        owner: 7,
        troops: { ...explorer.troops, category: TroopType.Knight },
      }),
      set("0x71", "ArmySlot", {
        game_id: 1,
        structure_id: 7,
        epoch: 0,
        slot: 0,
        explorer_id: 70,
        stamina: { ...bar, amount: "30" },
      }),
    ]);
    setBlockTimestampSource(() => 350);
    const home = { game_id: 1, entity_id: 7 };
    expect(troopSlots(store, home, TroopType.Knight)![0]).toEqual({ slot: 0, explorerId: 70n, bar });
    expect(troopSlots(store, home, TroopType.Paladin)![0]).toEqual({ slot: 0, explorerId: 0n, bar: null });
  });
  it("keeps an emptied place's bar and Oaths for any troop kind until the day ends, then starts it full with none", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 })]);
    const day = (timestamp: number) => {
      store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp });
      setBlockTimestampSource(() => timestamp);
    };
    day(351);
    const titans = oathBit(nativeOathConstants.TITANS);
    const bar = { amount: 7n, settled_at: 35, remainder: 0 };
    store.applyFacts([
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow()),
      set("0x7", "Structure", structure("0x111")),
      set("0x80", "RealmSlot", {
        game_id: 1,
        structure_id: 7,
        slot: 0,
        explorer_id: 0,
        stamina: { amount: "7", settled_at: "35", remainder: 0 },
        day: 0,
        refills: 0,
        oaths: titans,
      }),
      barracks(0),
    ]);
    const home = { game_id: 1, entity_id: 7 };
    const rules = store.get("SliceRules", { game_id: 1 })!.troop_stamina_config;
    const knight = { category: TroopType.Knight, tier: "T1" } as const;

    const fullOf = (oaths: number) =>
      troopStaminaLimits(rules, knight.category, knight.tier).staminaMax + oathStaminaBonus(oaths);

    for (const category of [TroopType.Knight, TroopType.Paladin])
      expect(troopSlots(store, home, category)![0]).toMatchObject({ slot: 0, explorerId: 0n, bar, oaths: titans });
    const today = troopSlots(store, home, TroopType.Knight)![0];
    expect(musterStamina(today, knight, 35, rules, 0, 1)).toEqual({ amount: 7, max: fullOf(titans) });

    day(400);
    const tomorrow = troopSlots(store, home, TroopType.Knight)![0];
    expect(tomorrow).toEqual({ slot: 0, explorerId: 0n, bar: "full", oaths: 0 });
    expect(musterStamina(tomorrow, knight, 40, rules, 0, 1)).toEqual({ amount: fullOf(0), max: fullOf(0) });
  });
  it("frees at zero a same-day slot whose roaming Deep army has died of poison", () => {
    const store = new NativeFactStore();
    const tickSeconds = 10;
    const baseLoss = 200n * RESOURCE_PRECISION_BIGINT;
    const initialCount = baseLoss * 2n;
    store.applyFacts([
      set("0x100", "SliceRules", {
        ...release.definition.rules,
        game_id: 1,
        day_unit_seconds: 100,
        tick_config: { ...release.definition.rules.tick_config, armies_tick_in_seconds: String(tickSeconds) },
      }),
    ]);
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    setBlockTimestampSource(() => 350);
    store.applyFacts([
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow()),
      set("0x4", "DeepRules", {
        game_id: 1,
        ring_spacing: 1,
        growth: [],
        edge_rings: 1,
        beasts: [{ count: "100", bow: false }],
        loss_per_tick: String(baseLoss),
        core_per_tick: "300",
        mine_per_tick: "300",
        building_pay: { center: 2, ring: 1 },
        altar_threshold: 100,
      }),
      set("0x7", "Structure", structure("0x111")),
      barracks(1),
      set("0x80", "RealmSlot", {
        game_id: 1,
        structure_id: 7,
        slot: 0,
        explorer_id: 70,
        stamina: { amount: "12", settled_at: "35", remainder: 0 },
        day: 0,
        refills: 0,
        oaths: 0,
      }),
      set("0x70", "ExplorerTroops", {
        ...explorer,
        explorer_id: 70,
        owner: 7,
        troops: { ...explorer.troops, count: String(initialCount), stamina: { Slot: 0 } },
      }),
      set("0x71", "ArmyDay", { game_id: 1, explorer_id: 70, day: "0" }),
      set("0x72", "ArmyProgress", { game_id: 1, explorer_id: 70, logistics: 0, oath_slots: 1, oaths: 0, oath_pick: 0 }),
      set("0x73", "DeepArmy", { game_id: 1, explorer_id: 70, last_tick: "35" }),
      set("0x74", "TileOccupancy", {
        game_id: 1,
        alt: false,
        col: 5,
        row: 5,
        entity_id: 70,
        category: 15,
        is_structure: false,
      }),
    ]);
    const home = { game_id: 1, entity_id: 7 };
    const held = { slot: 0, explorerId: 70n, bar: { amount: 12n, settled_at: 35, remainder: 0 } };
    const freed = {
      slot: 0,
      explorerId: 0n,
      bar: { amount: 0n, settled_at: 35, remainder: 0 },
      oaths: 0,
      effects: { until: 400, windows: [] },
    };
    const unused = { slot: 1, explorerId: 0n, bar: "full", oaths: 0 };

    expect(liveHomeArmies(store, 7, 1, 360).map((army) => army.explorer_id)).toEqual([70n]);
    expect(troopSlots(store, home, TroopType.Knight, 360)).toEqual([held, unused]);

    expect(liveHomeArmies(store, 7, 1, 370)).toEqual([]);
    expect(troopSlots(store, home, TroopType.Knight, 370)).toEqual([freed, unused]);

    store.applyFacts([
      set("0x72", "ArmyProgress", {
        game_id: 1,
        explorer_id: 70,
        logistics: 0,
        oath_slots: 1,
        oaths: oathBit(nativeOathConstants.VITRIOL),
        oath_pick: 0,
      }),
    ]);
    expect(liveHomeArmies(store, 7, 1, 370).map((army) => army.explorer_id)).toEqual([70n]);
    expect(troopSlots(store, home, TroopType.Knight, 370)).toEqual([held, unused]);
    expect(liveHomeArmies(store, 7, 1, 380).map((army) => army.explorer_id)).toEqual([70n]);
    expect(liveHomeArmies(store, 7, 1, 390)).toEqual([]);
    expect(troopSlots(store, home, TroopType.Knight, 390)).toEqual([
      { ...freed, oaths: oathBit(nativeOathConstants.VITRIOL) },
      unused,
    ]);

    store.applyFacts([remove("0x72", "ArmyProgress")]);
    expect(troopSlots(store, home, TroopType.Knight, 380)).toBeUndefined();
  });
  it("tells its readers of a head's clock only when it turns the season's day", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 }),
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow()),
    ]);
    const head = (timestamp: number) => store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp });
    const days: (number | undefined)[] = [];
    head(350);
    store.subscribe(() => days.push(store.subscriptionScope().known?.expedition?.day));
    const revision = store.getRevision();

    for (let second = 351; second < 400; second++) head(second);
    expect(days).toEqual([]);
    expect(store.getRevision()).toBe(revision);

    head(400);
    expect(days).toEqual([1]);
  });

  it("keeps incomplete scope invariants out of synchronous listeners", () => {
    const store = new NativeFactStore();
    const seen: (string | undefined)[] = [];
    store.subscribe(() => seen.push(store.requireOrAbsent("Guard", { game_id: 1, structure_id: 7, slot: 1 }).unknown));
    store.setSnapshot({ gameId: 1, complete: false, actor: "0x111", timestamp: 350 });
    store.applyFacts([
      set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 }),
      set("0x2", "SettlementRules", {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      set("0x3", "GameRegistry", gameRegistryRow()),
    ]);
    store.applyFacts([
      set("0x7", "Structure", structure("0x111")),
      set("0x8", "ExplorerTroops", { ...explorer, owner: 7, troops: { ...explorer.troops, count: "1" } }),
    ]);
    expect(seen.every((reason) => reason?.startsWith("INCOMPLETE_SNAPSHOT"))).toBe(true);
    expect(() => store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 })).not.toThrow();
    expect(seen.at(-1)).toContain("INCOMPLETE_SCOPE: Missing army day for scope entity 7");
    store.applyFacts([set("0x10", "ArmyDay", { game_id: 1, explorer_id: 7, day: "0" })]);
    expect(seen.at(-1)).toContain("INCOMPLETE_SCOPE: Expected one position for scope entity");
    expect(() =>
      store.applyFacts([set("0x9", "ResourceWeight", { game_id: 1, entity_id: 7, capacity: "1", weight: "0" })]),
    ).not.toThrow();
    expect(seen.at(-1)).toContain("INCOMPLETE_SCOPE: Expected one position for scope entity");
  });

  it("scopes a visited realm alongside the actor's own, and drops it when the visit ends", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 0 })]);
    const state = { gameId: 1, complete: true, actor: "0x111", timestamp: 350 };
    store.setSnapshot({ ...state, visit: "0x222" });
    expect(store.subscriptionScope().known).toEqual({ actor: "0x111", visit: "0x222" });
    store.setSnapshot(state);
    expect(store.subscriptionScope().known).toEqual({ actor: "0x111" });
  });

  it("notifies sparse readers when gates open without inventing a zero before its clock is known", () => {
    const store = new NativeFactStore();
    store.applyFacts([set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 })]);
    const state = { gameId: 1, complete: false, actor: "0x111", timestamp: undefined };
    const values: unknown[] = [];
    store.subscribe(() => values.push(store.requireOrAbsent("Guard", { game_id: 1, structure_id: 7, slot: 1 })));
    store.setSnapshot(state);
    const revision = store.getRevision();
    store.setSnapshot({ ...state, complete: true });
    expect(store.getRevision()).toBe(revision + 1);
    expect(values.at(-1)).toMatchObject({ unknown: expect.stringContaining("INCOMPLETE_SCOPE") });
    expect(store.subscriptionScope()).toBe(store.subscriptionScope());
    store.setSnapshot({ ...state, complete: true, actor: "0x222" });
    expect(store.requireOrAbsent("Guard", { game_id: 1, structure_id: 8, slot: 1 }).unknown).toContain(
      "INCOMPLETE_SCOPE",
    );
  });
});

it("keys a fact by an enum field: an army's running relic of each kind, read back by that kind", () => {
  const store = new NativeFactStore();
  store.applyFacts([
    {
      model: "ArmyRelicEffect",
      key: "0xa2",
      value: { game_id: 1, explorer_id: 201, kind: "Ward", rank: 3, expires_at: 2_800 },
    },
    {
      model: "ArmyRelicEffect",
      key: "0xa3",
      value: { game_id: 1, explorer_id: 201, kind: "Plunder", rank: 2, expires_at: 900 },
    },
  ] as never);
  expect(store.get("ArmyRelicEffect", { game_id: 1, explorer_id: 201, kind: "Ward" })?.rank).toBe(3);
  expect(store.get("ArmyRelicEffect", { game_id: 1, explorer_id: 201, kind: "Plunder" })?.expires_at).toBe(900n);
  expect(store.get("ArmyRelicEffect", { game_id: 1, explorer_id: 201, kind: "Blade" })).toBeUndefined();
  expect(() => store.get("ArmyRelicEffect", { game_id: 1, explorer_id: 201, kind: "Spear" as never })).toThrow();
});

it("keeps the wire identity through updates and removes it with its row", () => {
  const store = new NativeFactStore();
  const keys = { game_id: 1, entity_id: 7, resource_type: 1 };
  store.applyFacts([set("0xdead", "ResourceBalance", balance(7, "20"))]);
  expect(store.wireKeyOf("ResourceBalance", keys)).toBe("0xdead");
  expect(store.wireKeyOf("ResourceBalance", { ...keys, entity_id: 8 })).toBeUndefined();
  store.applyFacts([set(store.wireKeyOf("ResourceBalance", keys)!, "ResourceBalance", balance(7, "30"))]);
  expect(store.require("ResourceBalance", keys).balance).toBe(30n);
  store.applyFacts([remove(store.wireKeyOf("ResourceBalance", keys)!, "ResourceBalance")]);
  expect(store.get("ResourceBalance", keys)).toBeUndefined();
  expect(store.wireKeyOf("ResourceBalance", keys)).toBeUndefined();
});

it("answers for the season's last day once it has ended, as Herald does", () => {
  const store = new NativeFactStore();
  store.applyFacts([
    set("0x100", "SliceRules", { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 }),
    set("0x2", "SettlementRules", {
      game_id: 1,
      registration_start: 1,
      registration_limit: 2,
      spacing: 10,
      mode: "Single",
    }),
    set("0x3", "GameRegistry", gameRegistryRow({ end_at: "350" })),
    set("0x7", "Structure", structure("0x111")),
  ]);
  const scopeAt = (timestamp: number) => {
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp });
    return store.subscriptionScope().known?.expedition;
  };
  const lastDay = scopeAt(349);
  expect(lastDay?.day).toBe(0);
  expect(scopeAt(350)).toEqual(lastDay);
  expect(scopeAt(90_000)).toEqual(lastDay);
  expect(store.absenceKnown("TileOpt", { game_id: 1, alt: false, col: 66, row: 6 })).toEqual({ known: true });
});
