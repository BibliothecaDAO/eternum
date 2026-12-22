import { describe, expect, it } from "vitest";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { DEEP_RULES, deepRingRows } from "../../test-support/deep-rules";
import { NativeFactStore } from "../native-fact-store";
import { dayAtIndex } from "../../utils/days";
import explorer from "../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { StructureType, TileOccupier } from "@bibliothecadao/types";
import { gameRegistryRow } from "../../test-support/game-registry";
import type { GameSyncFact } from "../../sync/game-sync-types";
import { deepLayout } from "../../utils/deep-geometry";
import { deepSiteHolder, readDeepMap, readDeepSite } from "./deep-sites";

const gameId = 1;
const start = 100;
const daySeconds = 100;
const end = 10000;
const now = dayAtIndex(
  { startMainAt: start, endAt: end, scheduledEndAt: end, dayUnitSeconds: daySeconds, seed: 1n },
  0,
).end;
const spacing = 1024;
const rules = DEEP_RULES;

const fact = (model: string, id: number, value: Record<string, unknown>): GameSyncFact => ({
  model,
  key: String(id),
  value: { game_id: gameId, ...value },
});

function board() {
  const store = new NativeFactStore();
  store.applyFacts([
    fact("SliceRules", 1, { ...release.definition.rules, day_unit_seconds: daySeconds }),
    fact("SettlementRules", 1, { registration_start: 1, registration_limit: 2, spacing, mode: "Single" }),
    fact("GameRegistry", 1, gameRegistryRow({ end_at: String(end), scheduled_end_at: String(end) })),
    fact("DeepRules", 1, rules),
    ...deepRingRows(gameId).map((ring, index) => fact("DeepRing", index + 1, ring)),
    fact("DeepDay", 0, { day: "0", size: 1, points: [0, 1, 2, 3] }),
  ]);
  const snapshot = (complete: boolean, timestamp = now) =>
    store.setSnapshot({ gameId, complete, actor: null, timestamp });
  const grow = () => store.applyFacts([fact("DeepDay", 1, { day: "1", size: 2, points: [2, 0, 3, 1] })]);
  const sites = (count: number, day: number) => {
    store.applyFacts(
      deepLayout(spacing, rules, 2)
        .slice(0, count)
        .flatMap(({ col, row, ring }, slot) => {
          const entity_id = 100 + slot;
          return [
            fact("DeepSite", entity_id, { entity_id, ring, kind: 0, day: String(day), aspect: 0 }),
            fact("TileOccupancy", entity_id, {
              entity_id,
              col,
              row,
              alt: false,
              category: TileOccupier.DeepSite,
              is_structure: false,
            }),
            fact("Guard", entity_id, {
              structure_id: entity_id,
              slot: 0,
              oaths: 0,
              destroyed_tick: 0,
              troops: {
                ...explorer.expected.value.troops,
                count: "5",
                category: "Knight",
                tier: "T1",
                stamina: { Inline: { amount: "0", settled_at: "0", remainder: 0 } },
              },
            }),
          ];
        }),
    );
  };
  return { store, snapshot, grow, sites };
}

describe("the Deep map reader", () => {
  it.each([
    [true, 0, 0],
    [true, 13, 0],
    [true, 25, 1],
    [false, 13, 0],
  ])("waits for reconnect completeness (today present %s, %s sites on day %s)", (present, count, day) => {
    const { store, snapshot, grow, sites } = board();
    if (present) grow();
    sites(count, day);
    snapshot(false);
    expect(readDeepMap(store, now, gameId)).toEqual({ status: "syncing", reason: "INCOMPLETE_SNAPSHOT: DeepRules" });
  });

  it.each([
    [13, 0, "settling"],
    [13, 1, "settling"],
    [25, 1, "ready"],
  ] as const)("reads %s sites on day %s as %s from a complete snapshot", (count, day, status) => {
    const { store, snapshot, grow, sites } = board();
    grow();
    sites(count, day);
    snapshot(true);
    const map = readDeepMap(store, now, gameId);
    expect(map).toMatchObject({ status, day: { day: 1n, size: 2 } });
    expect("sites" in map && map.sites).toHaveLength(count);
  });

  it("keeps prior sites on the clock boundary and follows rolling and reconnect to readiness", () => {
    const { store, snapshot, grow, sites } = board();
    sites(13, 0);
    snapshot(true, start);
    expect(readDeepMap(store, start, gameId)).toMatchObject({ status: "ready", day: { day: 0n, size: 1 } });
    const unopened = readDeepMap(store, now, gameId);
    expect(unopened).toMatchObject({ status: "unopened", day: 1, latest: { day: 0n, size: 1 } });
    expect("sites" in unopened && unopened.sites.every(({ settled }) => !settled)).toBe(true);
    grow();
    expect(readDeepMap(store, now, gameId)).toMatchObject({ status: "settling", day: { day: 1n, size: 2 } });
    sites(20, 1);
    const connected = readDeepMap(store, now, gameId);
    expect(connected.status).toBe("settling");
    snapshot(false);
    expect(readDeepMap(store, now, gameId).status).toBe("syncing");
    snapshot(true);
    expect(readDeepMap(store, now, gameId)).toEqual(connected);
    sites(25, 1);
    expect(readDeepMap(store, now, gameId).status).toBe("ready");
  });

  it("waits for the clock when the next Deep day and its first rolled site arrive early", () => {
    const { store, snapshot, grow, sites } = board();
    sites(13, 0);
    snapshot(true, start);
    grow();
    sites(1, 1);

    expect(readDeepMap(store, start, gameId)).toEqual({ status: "syncing", reason: "DEEP_DAY_AHEAD_OF_CLOCK" });
    expect(readDeepSite(store, start, 100n, gameId)).toBeUndefined();
    expect(readDeepMap(store, now, gameId)).toMatchObject({ status: "settling", day: { day: 1n, size: 2 } });
    expect(readDeepSite(store, now, 100n, gameId)?.settled).toBe(true);
  });

  it("names the holder of a held site, and throws when the facts lack its structure", () => {
    const { store, snapshot, grow, sites } = board();
    grow();
    sites(25, 1);
    store.applyFacts([
      fact("DeepSite", 100, { entity_id: 100, ring: 0, kind: 0, day: "1", aspect: 2 }),
      fact("Structure", 100, {
        entity_id: 100,
        owner: "0xa1",
        base: {
          category: StructureType.DeepSite,
          level: 0,
          created_at: 1,
          troop_max_guard_count: 1,
          troop_max_explorer_count: 0,
          starting_troops_granted: false,
        },
        metadata: { realm_id: 0, village_realm: 0, has_wonder: false, order: 0, mine_kind: 0, deepest_depth: 0 },
        resources_packed: "0",
      }),
    ]);
    snapshot(true);
    const site = readDeepSite(store, now, 100n, gameId)!;
    expect(deepSiteHolder(store, site)).toBe(0xa1n);

    store.applyFacts([{ model: "Structure", key: "100", value: null }]);
    expect(() => deepSiteHolder(store, site)).toThrow("Native Structure is not synchronized");
  });

  it("throws when a complete board has no Deep day", () => {
    const { store, snapshot, sites } = board();
    sites(13, 0);
    store.applyFacts([{ model: "DeepDay", key: "0", value: null }]);
    snapshot(true, start);

    expect(() => readDeepMap(store, start, gameId)).toThrow("Missing Deep day");
  });

  it("distinguishes missing clock, disabled Deep, and contradictory complete data", () => {
    const { store, snapshot, grow } = board();
    grow();
    snapshot(true);
    expect(() => readDeepMap(store, now, gameId)).toThrow("Fewer than thirteen Deep sites");
    expect(readDeepMap(store, undefined, gameId)).toEqual({ status: "syncing", reason: "UNKNOWN_CLOCK" });
    const disabled = new NativeFactStore();
    disabled.setSnapshot({ gameId, complete: true, actor: null, timestamp: now });
    expect(readDeepMap(disabled, now, gameId)).toEqual({ status: "none", reason: "no Deep in this game" });
  });
});
