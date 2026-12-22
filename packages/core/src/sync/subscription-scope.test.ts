import { dayOf } from "../utils/days";
import { describe, expect, it } from "vitest";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import vectors from "../data/realm-layer-vectors.json";
import { rowInGameSyncScope } from "./model-manifest";
import { deriveGameSyncScope, scopeInputKeys, type ScopeRowReader } from "./subscription-scope";

// Day 0 runs from 300 for at least three 60 s units, so t=350 is on it.
const expedition = {
  dayUnitSeconds: 60,
  spacing: 1024,
  startMainAt: 300,
  scheduledEndAt: 300 + 21 * 20 * 60,
  endAt: 300 + 21 * 20 * 60,
  seed: 1n,
};
const rows = [
  { model: "ArmyDay", value: { explorer_id: "101", day: "0" } },
  { model: "ArmyDay", value: { explorer_id: "102", day: "0" } },
  { model: "PlayerEntry", value: { owner: "11", player: "3003" } },
  { model: "Structure", value: { entity_id: "1", owner: "10", base: { category: 1 }, metadata: { realm_id: 1 } } },
  { model: "Structure", value: { entity_id: "2", owner: "11", base: { category: 1 }, metadata: { realm_id: 2 } } },
  { model: "ExplorerTroops", value: { explorer_id: "101", owner: "1", troops: { count: "1000000000" } } },
  { model: "ExplorerTroops", value: { explorer_id: "102", owner: "2", troops: { count: "1000000000" } } },
  { model: "TileOccupancy", value: { entity_id: "101", category: "26", alt: false, col: 512, row: 1600 } },
  { model: "TileOccupancy", value: { entity_id: "102", category: "26", alt: false, col: 3200, row: 2700 } },
  { model: "HomeAspect", value: { home: "1", aspect: 3 } },
  { model: "HomeAspect", value: { home: "2", aspect: 4 } },
];
const HOLLOW_OF_REALM = { "1": "2:2", "2": "3:2" };
const read: ScopeRowReader = (model, spacing, keys) =>
  rows.filter(
    (row) => row.model === model && scopeInputKeys(model, row.value, spacing).some((key) => keys.includes(key)),
  );

const visit = () => deriveGameSyncScope("0xa", 350, expedition, read, "0xbbb");

describe("visited realm scope", () => {
  it("adds the resolved owner's buildings, research and armies without their map regions or nonce", () => {
    const scope = visit();
    expect(scope.expedition?.owners).toEqual(new Set(["10", "11", "3003"]));
    expect(scope.expedition?.realms).toEqual(new Set(["1", "2"]));
    expect(scope.expedition?.regions).toEqual(new Set(["0:0", "0:1", HOLLOW_OF_REALM[1], "0:3"]));
    expect(scope.expedition?.entities).toEqual(new Set(["1", "2", "101", "102"]));
    for (const model of ["Building", "RealmResearch", "TroopSlot", "RealmSlot"])
      expect(rowInGameSyncScope(model, { structure_id: "2", epoch: 0 }, scope)).toBe(true);
    expect(rowInGameSyncScope("TileOpt", { alt: false, col: 3200, row: 2700 }, scope)).toBe(false);
    const visitedArmyTile = rows.find((row) => row.model === "TileOccupancy" && row.value.entity_id === "102")!;
    expect(rowInGameSyncScope("TileOccupancy", visitedArmyTile.value, scope)).toBe(true);
    expect(rowInGameSyncScope("GameplayRejected", { actor: "11" }, scope)).toBe(false);
  });

  it("keeps morning muster on the acting realm even when the visitor has an army", () => {
    const withoutActingArmy: ScopeRowReader = (model, spacing, keys) =>
      read(model, spacing, keys).filter(({ value }) => model !== "ExplorerTroops" || value.owner !== "1");
    const scope = deriveGameSyncScope("0xa", 350, expedition, withoutActingArmy, "0xbbb");
    expect(scope.expedition?.regions).toEqual(new Set(["0:0", "0:1", HOLLOW_OF_REALM[1], "0:3"]));
  });

  it("drops visit-only rows on leaving and retains overlapping ownership", () => {
    const home = deriveGameSyncScope("0xa", 350, expedition, read);
    expect(rowInGameSyncScope("RealmResearch", { structure_id: "2" }, home)).toBe(false);
    expect(rowInGameSyncScope("RealmResearch", { structure_id: "1" }, home)).toBe(true);
    expect(deriveGameSyncScope("0xa", 350, expedition, read, "0xa").expedition).toEqual(home.expedition);
  });

  it("gives a spectator the watched realm's tiles without its actor-only events", () => {
    const scope = deriveGameSyncScope(undefined, 350, expedition, read, "0xbbb");
    expect(scope.actor).toBeUndefined();
    expect(scope.expedition?.regions).toEqual(new Set(["1:0", "1:1", HOLLOW_OF_REALM[2], "1:3"]));
    expect(rowInGameSyncScope("TileOpt", { alt: false, col: 3200, row: 2700 }, scope)).toBe(true);
    expect(rowInGameSyncScope("TileOpt", { alt: false, col: 512, row: 1600 }, scope)).toBe(false);
    expect(rowInGameSyncScope("GameplayRejected", { actor: "11" }, scope)).toBe(false);
    expect(deriveGameSyncScope(undefined, 350, expedition, read).expedition?.regions).toEqual(new Set());
    expect(deriveGameSyncScope(undefined, 350, expedition, read, "0xa").expedition?.regions).toEqual(
      new Set(["0:0", "0:1", HOLLOW_OF_REALM[1], "0:3"]),
    );
  });

  it("rejects invalid visit addresses", () => {
    for (const value of ["0x0", `0x${((1n << 251n) - 256n).toString(16)}`])
      expect(() => deriveGameSyncScope("0xa", 350, expedition, read, value)).toThrow("Invalid gameplay account");
  });
});

it("keeps the home's surface and its ring while every army stands in an Ethereal layer, and moves it with the day", () => {
  // Realm 1's only army stands at row 1600, Ethereal I (band 1) below day 0's surface region 0:0, where the realm stands
  // at (512, 512); the owner's production stream lost exactly that surface (reports: prod deploy bug, 4 November).
  const scope = deriveGameSyncScope("0xa", 350, expedition, read);
  expect(scope.expedition?.regions).toEqual(new Set(["0:0", "0:1", HOLLOW_OF_REALM[1], "0:3"]));
  const ring = [
    [513, 512],
    [511, 512],
    [512, 511],
    [512, 513],
  ];
  for (const [col, row] of ring) {
    expect(rowInGameSyncScope("TileOpt", { alt: false, col, row }, scope)).toBe(true);
    expect(rowInGameSyncScope("TileOccupancy", { entity_id: "0", category: "0", alt: false, col, row }, scope)).toBe(
      true,
    );
  }
  const tomorrow = deriveGameSyncScope("0xa", dayOf(expedition, 350)!.end, expedition, read);
  expect(tomorrow.expedition?.regions).toEqual(new Set(["0:4", "0:5", "2:6", "0:7"]));
});

it("keeps Veil, Hollow, and depth-3 regions in scope with zero armies while preserving visited-realm privacy", () => {
  const withoutArmies: ScopeRowReader = (model, spacing, keys) =>
    model === "ExplorerTroops" ? [] : read(model, spacing, keys);
  const own = deriveGameSyncScope("0xa", 350, expedition, withoutArmies);
  expect(own.expedition?.regions).toEqual(new Set(["0:0", "0:1", HOLLOW_OF_REALM[1], "0:3"]));
  for (const [col, row] of [
    [512, 512],
    [512, 1536],
    [2560, 2560],
    [512, 3584],
  ]) {
    expect(rowInGameSyncScope("TileOpt", { alt: false, col, row }, own)).toBe(true);
    expect(rowInGameSyncScope("TileOccupancy", { entity_id: "0", category: "0", alt: false, col, row }, own)).toBe(
      true,
    );
    expect(rowInGameSyncScope("ExpeditionSite", { entity_id: "50", alt: false, col, row }, own)).toBe(true);
  }
  expect(rowInGameSyncScope("TileOpt", { alt: false, col: 512, row: 2560 }, own)).toBe(false);
  const visiting = deriveGameSyncScope("0xa", 350, expedition, withoutArmies, "0xbbb");
  expect(visiting.expedition?.regions).toEqual(new Set(["0:0", "0:1", HOLLOW_OF_REALM[1], "0:3"]));
  for (const row of [512, 1536, 2560, 3584]) {
    expect(rowInGameSyncScope("TileOpt", { alt: false, col: 1536, row }, visiting)).toBe(false);
    expect(rowInGameSyncScope("ExpeditionSite", { entity_id: "51", alt: false, col: 1536, row }, visiting)).toBe(false);
  }
});

it("retains the cleared site's facts by its own coordinate, then drops yesterday's region", () => {
  const site = { model: "ExpeditionSite", value: { entity_id: "999", alt: false, col: 513, row: 1600 } };
  const withSite: ScopeRowReader = (model, spacing, keys) =>
    [...rows, site].filter(
      (row) => row.model === model && scopeInputKeys(model, row.value, spacing).some((key) => keys.includes(key)),
    );
  const today = deriveGameSyncScope("0xa", 350, expedition, withSite);
  expect(today.expedition?.entities.has("999")).toBe(true);
  for (const model of ["Structure", "ExpeditionSite"]) expect(rowInGameSyncScope(model, site.value, today)).toBe(true);
  const tomorrow = deriveGameSyncScope("0xa", dayOf(expedition, 350)!.end, expedition, withSite);
  expect(tomorrow.expedition?.entities.has("999")).toBe(false);
  expect(rowInGameSyncScope("ExpeditionSite", site.value, tomorrow)).toBe(false);
});

it("drops expired armies before reading positions on the shared map", () => {
  const nextDay = dayOf(expedition, 350)!.end;
  const nextRows = [
    ...rows.filter((row) => row.model !== "TileOccupancy"),
    { model: "ExplorerTroops", value: { explorer_id: "103", owner: "1", troops: { count: "1000000000" } } },
    { model: "ArmyDay", value: { explorer_id: "103", day: "1" } },
    { model: "TileOccupancy", value: { entity_id: "103", category: "26", alt: false, col: 512, row: 1600 } },
  ];
  const readNext: ScopeRowReader = (model, spacing, keys) =>
    nextRows.filter(
      (row) => row.model === model && scopeInputKeys(model, row.value, spacing).some((key) => keys.includes(key)),
    );
  const scope = deriveGameSyncScope("0xa", nextDay, expedition, readNext);
  expect(scope.expedition!.entities.has("103")).toBe(true);
  expect(scope.expedition!.entities.has("101")).toBe(false);
  expect(scope.expedition!.day).toBe(1);
});

it("includes shared Deep field armies and every garrison home with its home facts", () => {
  const extra: typeof rows = [
    { model: "DeepSite", value: { entity_id: "200", kind: 0, day: "0" } },
    { model: "TileOccupancy", value: { entity_id: "200", category: "46", alt: false, col: 512, row: 3584 } },
    { model: "TileOccupancy", value: { entity_id: "301", category: "26", alt: false, col: 511, row: 3584 } },
    { model: "GarrisonSlot", value: { structure_id: "200", slot: 3, home: "9" } },
    { model: "ExplorerTroops", value: { explorer_id: "301", owner: "8", troops: { count: "1000000000" } } },
  ];
  const shared: ScopeRowReader = (model, spacing, keys) =>
    [...rows, ...extra].filter(
      (row) => row.model === model && scopeInputKeys(model, row.value, spacing).some((key) => keys.includes(key)),
    );
  const scope = deriveGameSyncScope("0xa", 350, expedition, shared);
  expect(scope.expedition?.regions).toContain("0:3");
  for (const id of ["200", "301", "8", "9"]) expect(scope.expedition?.entities).toContain(id);
  const otherRealm = deriveGameSyncScope("0xb", 350, expedition, shared);
  expect(otherRealm.expedition?.regions).toContain("0:3");
  for (const id of ["200", "301", "8", "9"]) expect(otherRealm.expedition?.entities).toContain(id);
  expect(rowInGameSyncScope("ExplorerTroops", { explorer_id: "301", owner: "8" }, scope)).toBe(true);
  expect(rowInGameSyncScope("DeepArmy", { explorer_id: "301" }, scope)).toBe(true);
  expect(rowInGameSyncScope("Structure", { entity_id: "9" }, scope)).toBe(true);
  expect(rowInGameSyncScope("RealmSlot", { structure_id: "9", slot: 0 }, scope)).toBe(true);
  expect(rowInGameSyncScope("RealmSlot", { structure_id: "10", slot: 0 }, scope)).toBe(false);
  expect(rowInGameSyncScope("TroopSlot", { structure_id: "9", category: 2 }, scope)).toBe(true);
  expect(rowInGameSyncScope("TroopSlot", { structure_id: "10", category: 0 }, scope)).toBe(false);
  expect(rowInGameSyncScope("RealmResearch", { structure_id: "9" }, scope)).toBe(false);
});

it("includes the own Aspect's member identities, every Aspect member's home alone, and shared race heights without adding their private map regions", () => {
  const teamRows = [
    ...rows.filter(({ model }) => model !== "HomeAspect"),
    { model: "Structure", value: { entity_id: "3", owner: "12", base: { category: 1 }, metadata: { realm_id: 3 } } },
    { model: "HomeAspect", value: { home: "1", aspect: 1 } },
    { model: "HomeAspect", value: { home: "3", aspect: 1 } },
    { model: "HomeAspect", value: { home: "2", aspect: 2 } },
    { model: "HomeAspect", value: { home: "4", aspect: 2 } },
    { model: "AspectHyperstructure", value: { aspect: 1, height: 2000 } },
  ];
  const teamRead: ScopeRowReader = (model, spacing, keys) =>
    teamRows.filter(
      (row) => row.model === model && scopeInputKeys(model, row.value, spacing).some((key) => keys.includes(key)),
    );
  const own = deriveGameSyncScope("0xa", 350, expedition, teamRead);
  expect(own.expedition?.entities).toEqual(new Set(["1", "101", "3"]));
  expect(own.expedition?.regions).toEqual(new Set(["0:0", "0:1", "0:2", "0:3"]));
  expect(rowInGameSyncScope("Structure", { entity_id: "3" }, own)).toBe(true);
  expect(rowInGameSyncScope("EntityName", { entity_id: "3" }, own)).toBe(true);
  expect(rowInGameSyncScope("Building", { structure_id: "3" }, own)).toBe(false);
  expect(rowInGameSyncScope("Structure", { entity_id: "4" }, own)).toBe(true);
  for (const model of ["ResourceBalance", "EntityName"])
    expect(rowInGameSyncScope(model, { entity_id: "4" }, own)).toBe(false);
  expect(rowInGameSyncScope("Building", { structure_id: "4" }, own)).toBe(false);
  const visitingFellow = deriveGameSyncScope("0xa", 350, expedition, teamRead, "0xc");
  expect(visitingFellow.expedition?.realms).toEqual(new Set(["1", "3"]));
  expect(rowInGameSyncScope("Building", { structure_id: "3" }, visitingFellow)).toBe(true);
  const visiting = deriveGameSyncScope("0xa", 350, expedition, teamRead, "0xbbb");
  expect(rowInGameSyncScope("Structure", { entity_id: "4" }, visiting)).toBe(true);
  expect(visiting.expedition?.regions).toEqual(own.expedition?.regions);
  const watching = deriveGameSyncScope(undefined, 350, expedition, teamRead, "0xbbb");
  expect(rowInGameSyncScope("Structure", { entity_id: "4" }, watching)).toBe(true);
  expect(rowInGameSyncScope("Structure", { entity_id: "3" }, watching)).toBe(true);
  expect(rowInGameSyncScope("ResourceBalance", { entity_id: "3" }, watching)).toBe(false);
  expect(rowInGameSyncScope("AspectHyperstructure", { aspect: 1, height: 2000 }, watching)).toBe(true);
});

it("holds the regions the contract places a realm's layers in, and no Hollow while its Aspect is unknown", () => {
  const { season, places } = vectors;
  const rules = {
    seed: BigInt(season.seed),
    startMainAt: season.start_main_at,
    endAt: season.end_at,
    scheduledEndAt: season.scheduled_end_at,
    dayUnitSeconds: season.day_unit_seconds,
    spacing: release.definition.settlement.spacing,
  };
  for (const { region, aspect, timestamp, regions } of places) {
    const home = {
      model: "Structure",
      value: { entity_id: String(region), owner: "10", base: { category: 1 }, metadata: { realm_id: region } },
    };
    const membership = { model: "HomeAspect", value: { home: String(region), aspect } };
    const reader =
      (held: { model: string; value: object }[]): ScopeRowReader =>
      (model, spacing, keys) =>
        held.filter(
          (row) => row.model === model && scopeInputKeys(model, row.value, spacing).some((key) => keys.includes(key)),
        ) as never;
    const held = regions.map(([col, row]) => `${col}:${row}`);
    expect(deriveGameSyncScope("0xa", timestamp, rules, reader([home, membership])).expedition?.regions).toEqual(
      new Set(held),
    );
    expect(deriveGameSyncScope("0xa", timestamp, rules, reader([home])).expedition?.regions).toEqual(
      new Set(held.filter((_, layer) => layer !== 2)),
    );
  }
});
