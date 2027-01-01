import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { nativeSurfaceLand } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeReleaseConstants } from "../../../../contracts/l3/world-native/schema/client.gen";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aspects,
  BiomeIdToType,
  BiomeType,
  BiomeTypeToId,
  ResourcesIds,
  StructureType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import * as timestamp from "./timestamp";
import {
  armyEtherealLayer,
  EXPEDITION_LAYERS,
  cameraLayer,
  dayOf,
  entityHomeNamespace,
  hasSharedDeep,
  expeditionDayEndsAt,
  expeditionDepth,
  expeditionRealmSite,
  isArmyCrossing,
  isAtExpeditionSpire,
  isEtherealTile,
  insideExpeditionRegion,
  liveHomeArmies,
  structureEntryPosition,
  structureMapPosition,
  structureLocalPosition,
  siteHoldsOath,
  siteReward,
  spireEtherealView,
  realmPlaceInLayer,
  LOCAL_VIEW_REACH,
  expeditionLandAt,
  readExpeditionRules,
  surfaceClimateAt,
  darkGrowthPercent,
  isInTheDark,
  isNearHome,
  ambushRisk,
  isCurrentExpeditionArmy,
} from "./expeditions";
import { deepCenter } from "./deep-geometry";
import vectors from "../data/realm-layer-vectors.json";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";

const structure = (overrides: { realm_id?: number; category?: StructureType } = {}) =>
  ({
    game_id: 7,
    entity_id: overrides.realm_id ?? 3,
    base: { category: overrides.category ?? StructureType.Realm },
    metadata: { realm_id: overrides.realm_id ?? 3 },
  }) as never;

// Four-hour units from t=86400, days drawn from seed 1; spacing 10, so day d's regions are rows 40d..40d+39.
const rules = {
  dayUnitSeconds: 14_400,
  spacing: 10,
  startMainAt: 86_400,
  scheduledEndAt: 86_400 + 21 * 20 * 14_400,
  endAt: 86_400 + 21 * 20 * 14_400,
  seed: 1n,
};
const expeditionRules = {
  RingRules: { pay_percent: 75 },
  Guard: { troops: { category: "Knight" } },
  SliceRules: { day_unit_seconds: rules.dayUnitSeconds },
  SettlementRules: { spacing: rules.spacing },
  GameRegistry: {
    start_main_at: BigInt(rules.startMainAt),
    scheduled_end_at: BigInt(rules.endAt),
    end_at: BigInt(rules.endAt),
    seed: rules.seed,
  },
};
/** The first second of season day `index`. */
const dayStart = (index: number) => {
  let day = dayOf(rules, rules.startMainAt)!;
  while (day.index < index) day = dayOf(rules, day.end)!;
  return day.start;
};

const storeWith = (rows: Record<string, unknown>) => ({
  absenceKnown: () => ({ known: true as const }),
  get: (model: string) => rows[model],
  entityOccupancy: () => rows.TileOccupancy as { col: number; row: number; alt: boolean } | undefined,
  require: (model: string) => {
    if (!(model in rows)) throw new Error(`missing ${model}`);
    return rows[model];
  },
});

describe("structureMapPosition", () => {
  afterEach(() => vi.restoreAllMocks());

  it("maps an off-map Frontier realm to today's expedition site", () => {
    vi.spyOn(timestamp, "getBlockTimestamp").mockReturnValue({ currentBlockTimestamp: dayStart(1) + 10 } as never);
    const store = storeWith(expeditionRules);
    expect(structureMapPosition(store, structure({ realm_id: 3 }))).toEqual({
      x: 25,
      y: 45,
      alt: false,
    });
  });

  it("keeps the local realm terrain reference stable across Frontier days", () => {
    const store = storeWith(expeditionRules);
    for (const day of [1, 2]) {
      vi.spyOn(timestamp, "getBlockTimestamp").mockReturnValue({ currentBlockTimestamp: dayStart(day) } as never);
      expect(structureLocalPosition(store, structure({ realm_id: 3 }))).toEqual({
        x: 4294967290,
        y: 4294967293,
        alt: false,
      });
    }
  });

  it("keeps every hex the local view reads around a Frontier realm inside the tile key's range", () => {
    vi.spyOn(timestamp, "getBlockTimestamp").mockReturnValue({ currentBlockTimestamp: dayStart(1) } as never);
    const store = storeWith(expeditionRules);
    for (const realmId of [1, 3098, 8000]) {
      const { x, y } = structureLocalPosition(store, structure({ realm_id: realmId }));
      for (const edge of [x + LOCAL_VIEW_REACH, y + LOCAL_VIEW_REACH]) expect(edge).toBeLessThanOrEqual(2 ** 32 - 1);
    }
  });

  it("keeps every other structure on its own coordinate", () => {
    for (const alt of [false, true]) {
      const store = storeWith({ TileOccupancy: { col: 12, row: 18, alt } });
      expect(structureMapPosition(store, structure())).toEqual({ x: 12, y: 18, alt });
    }
  });

  it("fails loudly when an on-map structure has no occupancy", () => {
    const store = storeWith({ SliceRules: { day_unit_seconds: 0 } });
    expect(() => structureMapPosition(store, structure())).toThrow("Missing native position");
  });
});

describe("liveHomeArmies", () => {
  afterEach(() => vi.restoreAllMocks());

  const army = (explorer_id: number, y: number, count = 1_000n, owner = 42, day = 0) => ({
    day,
    explorer_id,
    owner,
    position: { x: 25, y, alt: false },
    troops: { count },
  });
  const armiesStore = (rules: Record<string, unknown>, armies: ReturnType<typeof army>[]) => ({
    ...storeWith(rules),
    require: (model: string, keys: { explorer_id: number }) =>
      model === "ArmyDay"
        ? { day: armies.find((army) => army.explorer_id === keys.explorer_id)!.day }
        : storeWith(rules).require(model),
    armiesAtHome: (_game: number, home: number) => armies.filter((army) => army.owner === home),
    entityOccupancy: (_game: number, id: number) => {
      const army = armies.find((army) => army.explorer_id === id);
      return army && { col: army.position.x, row: army.position.y, alt: army.position.alt };
    },
  });
  const atFloor = (seconds: number) =>
    vi.spyOn(timestamp, "getBlockTimestamp").mockReturnValue({
      currentBlockTimestamp: seconds,
      currentDefaultTick: seconds,
    } as never);

  it("counts today's armies, and none from an earlier day once the day rolls over", () => {
    // Day 0's region rows are 0..39 (spacing 10, four rows of regions a day); day 1's are 40..79.
    const store = armiesStore(expeditionRules, [army(1, 5), army(2, 6), army(3, 7, 0n), army(4, 5, 1_000n, 99)]);
    atFloor(rules.startMainAt + 60);
    expect(liveHomeArmies(store as never, 42, 7).map(({ explorer_id }) => explorer_id)).toEqual([1, 2]);

    atFloor(dayStart(1) + 1);
    expect(liveHomeArmies(store as never, 42, 7)).toEqual([]);
  });

  it("uses allocation days when two days' armies share the same map tile", () => {
    const store = armiesStore(expeditionRules, [army(1, 35, 1_000n, 42, 0), army(2, 35, 1_000n, 42, 1)]);
    atFloor(dayStart(1));
    expect(liveHomeArmies(store as never, 42, 7).map(({ explorer_id }) => explorer_id)).toEqual([2]);
    atFloor(dayStart(2));
    expect(liveHomeArmies(store as never, 42, 7)).toEqual([]);
  });

  it("counts every army with troops in a game without expeditions", () => {
    const store = armiesStore({ SliceRules: { day_unit_seconds: 0 } }, [army(1, 5), army(2, 900), army(3, 7, 0n)]);
    atFloor(86400 * 9);
    expect(liveHomeArmies(store as never, 42, 7).map(({ explorer_id }) => explorer_id)).toEqual([1, 2]);
  });

  it("names the Ethereal layer each army stands in, and none on the surface or without expeditions", () => {
    // Day 0: the surface is rows 0..9, Ethereal I rows 10..19, Ethereal III rows 30..39.
    const store = armiesStore(expeditionRules, [army(1, 6), army(2, 15), army(3, 35)]);
    expect([1, 2, 3].map((id) => armyEtherealLayer(store as never, 7, id))).toEqual([undefined, 1, 3]);
    const plain = armiesStore({ SliceRules: { day_unit_seconds: 0 } }, [army(2, 15)]);
    expect(armyEtherealLayer(plain as never, 7, 2)).toBeUndefined();
  });

  describe("a look into a spire's Ethereal layer", () => {
    const realm = { game_id: 7, entity_id: 42 } as never;
    const facts = { ...expeditionRules, HomeAspect: { aspect: 2 } };

    it("goes to the realm's army in that layer today", () => {
      const store = armiesStore(facts, [army(1, 6), army(2, 25)]);
      atFloor(rules.startMainAt + 60);
      expect(spireEtherealView(store as never, { realm, targetDepth: 2 })).toEqual({ col: 25, row: 25 });
    });

    it("goes to the realm's own Veil and its Aspect's Hollow while none of its armies is there", () => {
      const store = armiesStore(facts, [army(1, 6), army(2, 25, 1_000n, 99)]);
      atFloor(rules.startMainAt + 60);
      expect(spireEtherealView(store as never, { realm, targetDepth: 1 })).toEqual({ col: 415, row: 15 });
      expect(spireEtherealView(store as never, { realm, targetDepth: 2 })).toEqual({ col: 15, row: 25 });
    });

    it("has no Hollow to show while the realm's Aspect is unknown", () => {
      const store = armiesStore(expeditionRules, []);
      atFloor(rules.startMainAt + 60);
      expect(spireEtherealView(store as never, { realm, targetDepth: 2 })).toBeNull();
      expect(realmPlaceInLayer(store as never, realm, 1, rules.startMainAt + 60)).toEqual({ col: 415, row: 15 });
    });
  });
});

describe("the places and the land shared with the contract", () => {
  const { season, places, land } = vectors;
  const calendar = {
    seed: BigInt(season.seed),
    startMainAt: season.start_main_at,
    endAt: season.end_at,
    scheduledEndAt: season.scheduled_end_at,
    dayUnitSeconds: season.day_unit_seconds,
    spacing: release.definition.settlement.spacing,
  };

  it("cover two realms of every Aspect on the first and the last day", () => {
    const last = dayOf(calendar, calendar.endAt - 1)!.index;
    const cells = places.map(({ aspect, region, day }) => `${aspect}:${region}:${day}`);
    expect(new Set(cells).size).toBe(aspects.length * 2 * 2);
    expect(new Set(places.map(({ day }) => day))).toEqual(new Set([0, last]));
    expect(new Set(places.map(({ aspect }) => aspect))).toEqual(new Set(aspects.map(({ id }) => id)));
  });

  it.each(places)("places realm $region of Aspect $aspect in every layer on day $day", (place) => {
    const { region, aspect, timestamp } = place;
    const at = EXPEDITION_LAYERS.map((layer) => expeditionRealmSite(calendar, region, timestamp, { layer, aspect })!);
    const centre = (index: number) => index * calendar.spacing + calendar.spacing / 2;
    expect(at.map(({ col, row }) => [col, row])).toEqual(place.regions.map((region) => region.map(centre)));
  });

  it("draws the contract's land under unopened tiles at the map's far end on the last day", () => {
    expect(land.spacing).toBeGreaterThanOrEqual(calendar.spacing);
    const store = storeWith({
      SliceRules: { ...release.definition.rules, day_unit_seconds: season.day_unit_seconds },
      GameRegistry: season,
      SettlementRules: { spacing: land.spacing },
      GameRelease: { release_id: nativeReleaseConstants.SURFACE_LAND_RELEASE },
    });
    const drawn = land.tiles.map(([col, row]) => [
      col,
      row,
      BiomeTypeToId[expeditionLandAt(store as never, 7, { col: col!, row: row!, alt: false })!],
    ]);
    expect(drawn).toEqual(land.tiles);
  });
});

describe("expedition spire", () => {
  it("takes an army on the spire or beside it, and nowhere else", () => {
    const spire = { col: 25, row: 46 };
    expect(isAtExpeditionSpire(spire, { x: 25, y: 46 })).toBe(true);
    expect(isAtExpeditionSpire(spire, { x: 26, y: 46 })).toBe(true);
    expect(isAtExpeditionSpire(spire, { x: 27, y: 46 })).toBe(false);
  });
});

describe("isEtherealTile", () => {
  it("draws Veil to III with the ethereal surface, and each day's surface without it", () => {
    // Spacing 10: day 1's surface is rows 40..49, its Ethereal I to III rows 50..79, day 2's surface rows 80..89.
    expect([45, 49, 50, 65, 79, 80].map((row) => isEtherealTile(rules, { row, alt: false }))).toEqual([
      false,
      false,
      true,
      true,
      true,
      false,
    ]);
  });

  it("draws Eternum's other layer ethereal, and nothing else in a game without expeditions", () => {
    expect(isEtherealTile(null, { row: 65, alt: true })).toBe(true);
    expect(isEtherealTile(null, { row: 65, alt: false })).toBe(false);
  });
});

describe("isArmyCrossing", () => {
  const at = (col: number, row: number, alt = false) => ({ col, row, alt });

  it("crosses through the spire into the Ethereal layer a region down, as enter_depth places the army, and walks inside a region", () => {
    const store = storeWith(expeditionRules);
    // Day 1's surface region of home 3 is rows 40..49, columns 20..29; Ethereal I lies a spacing below, rows 50..59.
    for (const [from, to, crossing] of [
      [at(25, 46), at(25, 56), true],
      [at(25, 46), at(25, 76), true],
      [at(25, 46), at(26, 47), false],
      [at(20, 40), at(29, 49), false],
    ] as const) {
      expect(isArmyCrossing(store, 7, from, to), JSON.stringify(to)).toBe(crossing);
    }
  });

  it("crosses between map layers in any game, and walks everywhere else without expeditions", () => {
    const store = storeWith({ ...expeditionRules, SliceRules: { day_unit_seconds: 0 } });
    expect(isArmyCrossing(store, 7, at(25, 46), at(25, 46, true))).toBe(true);
    expect(isArmyCrossing(store, 7, at(25, 46), at(25, 56))).toBe(false);
  });
});

it("expeditionDayEndsAt holds to each of its rules", () => {
  const cases: [string, Parameters<typeof expeditionDayEndsAt>, unknown][] = [
    ["ends the day where the next drawn day starts", [rules, dayStart(2) + 5], dayStart(3)],
    ["starts a new day exactly on the boundary", [rules, dayStart(3)], dayStart(4)],
    ["counts down to the season's start before it", [rules, rules.startMainAt - 5], rules.startMainAt],
  ];
  for (const [rule, input, expected] of cases) {
    expect(expeditionDayEndsAt(...input), rule).toEqual(expected);
  }
});

it("counts season days from the exact start, whatever the time of day", () => {
  const offset = { ...rules, startMainAt: rules.startMainAt + 2_350 };
  expect(dayOf(offset, offset.startMainAt)?.index).toBe(0);
  expect(dayOf(offset, dayOf(offset, offset.startMainAt)!.end - 1)?.index).toBe(0);
  expect(dayOf(offset, dayOf(offset, offset.startMainAt)!.end)?.index).toBe(1);
});

describe("siteReward", () => {
  const guard = 1_100n * RESOURCE_PRECISION_BIGINT;
  const siteOf = (category: StructureType, changes: { initial_guard_count?: bigint; clear?: object } = {}) =>
    ({
      game_id: 7,
      entity_id: 9n,
      col: 5,
      row: 0,
      category,
      initial_guard_count: guard,
      clear: null,
      ...changes,
    }) as never;
  const rewardOf = (site: ReturnType<typeof siteOf>, rows: object = {}) =>
    siteReward(storeWith({ ...expeditionRules, ...rows }) as never, site);

  it.each([
    [StructureType.Beasts, ResourcesIds.Wheat],
    [StructureType.Camp, ResourcesIds.Labor],
    [StructureType.Rift, ResourcesIds.Essence],
  ])("pays one share of the starting guard for every kind (category %s)", (category, resourceType) => {
    expect(rewardOf(siteOf(category))).toEqual({ resourceType, amount: 825n * RESOURCE_PRECISION_BIGINT });
    expect(rewardOf(siteOf(category, { initial_guard_count: 3n }))?.amount).toBe(2n);
  });

  it("pays no resource for a band, a ruin, a ring that pays nothing or a site already cleared", () => {
    expect(rewardOf(siteOf(StructureType.Beasts), { Guard: { troops: { category: "Archer" } } })).toBeNull();
    expect(rewardOf(siteOf(StructureType.Ruin))).toBeNull();
    expect(rewardOf(siteOf(StructureType.Camp), { RingRules: { pay_percent: 0 } })).toBeNull();
    for (const category of [StructureType.Camp, StructureType.Rift])
      expect(rewardOf(siteOf(category, { clear: { explorer_id: 1n, home_id: 7n, reward: null } }))).toBeNull();
  });

  it("pays no resource for a Veil boss, and leaves the Oaths to the Surface's bands, as the contract does", () => {
    const archers = { Guard: { troops: { category: "Archer" } } };
    const herd = (row: number) => ({ ...(siteOf(StructureType.Beasts) as object), row }) as never;
    const oathAt = (row: number) => siteHoldsOath(storeWith({ ...expeditionRules, ...archers }) as never, herd(row));
    expect(rewardOf(siteOf(StructureType.VeilBoss))).toBeNull();
    expect(oathAt(5)).toBe(true);
    expect(oathAt(15)).toBe(false);
    expect(oathAt(25)).toBe(false);
  });

  it("leaves the reward unknown until the beast's guard and the ring's rules are known", () => {
    expect(rewardOf(siteOf(StructureType.Beasts))?.amount).toBe(825n * RESOURCE_PRECISION_BIGINT);
    expect(rewardOf(siteOf(StructureType.Beasts), { Guard: undefined })).toBeUndefined();
    expect(rewardOf(siteOf(StructureType.Camp), { RingRules: undefined })).toBeUndefined();
  });

  it("reads the row of the layer and ring the site stands in, counted outward on the Surface and inward in the Veil, and none in the Hollow, which pays nothing", () => {
    const spacing = 40;
    const asked: unknown[] = [];
    const rows = storeWith({ ...expeditionRules, SettlementRules: { spacing } });
    const store = {
      ...rows,
      get: (model: string, keys?: unknown) => {
        if (model === "RingRules") asked.push(keys);
        return rows.get(model);
      },
    };
    const steps = [1, 5, 6, 10, 11, 15, 16];
    for (const layer of [0, 1, 2])
      for (const step of steps)
        siteReward(
          store as never,
          {
            ...(siteOf(StructureType.Camp) as object),
            col: spacing / 2 + step,
            row: spacing * layer + spacing / 2,
          } as never,
        );
    const outward = [1, 1, 2, 2, 3, 3, 4];
    const inward = [3, 3, 2, 2, 1, 1, 4];
    expect(asked).toEqual(
      [outward, inward].flatMap((rings, layer) => rings.map((ring) => ({ game_id: 7, layer, ring }))),
    );
  });
});

it("has no season day or map site before the exact start", () => {
  const late = { ...rules, startMainAt: 86400 + 3600 };
  for (const now of [0, 86400, late.startMainAt - 1]) {
    expect(dayOf(late, now)).toBeNull();
    expect(expeditionRealmSite(late, 1, now)).toBeNull();
    vi.spyOn(timestamp, "getBlockTimestamp").mockReturnValue({ currentBlockTimestamp: now } as never);
    expect(
      structureMapPosition(
        storeWith({
          ...expeditionRules,
          GameRegistry: {
            start_main_at: BigInt(late.startMainAt),
            scheduled_end_at: BigInt(late.endAt),
            end_at: BigInt(late.endAt),
            seed: late.seed,
          },
        }),
        structure(),
      ),
    ).toBeNull();
  }
  expect(dayOf(late, late.startMainAt)?.index).toBe(0);
  expect(expeditionRealmSite(late, 1, late.startMainAt)).toEqual({ col: 5, row: 5 });
  vi.restoreAllMocks();
});

it("opens a realm founded before the season on the site it stands on the first day, and keeps the last day's after the end", () => {
  const late = { ...rules, startMainAt: 86400 + 3600 };
  const store = storeWith({
    ...expeditionRules,
    GameRegistry: {
      start_main_at: BigInt(late.startMainAt),
      scheduled_end_at: BigInt(late.endAt),
      end_at: BigInt(late.endAt),
      seed: late.seed,
    },
  });
  const entryAt = (now: number) => {
    vi.spyOn(timestamp, "getBlockTimestamp").mockReturnValue({ currentBlockTimestamp: now } as never);
    return structureEntryPosition(store, structure());
  };
  const siteAt = (now: number) => {
    const site = expeditionRealmSite(late, 3, now)!;
    return { x: site.col, y: site.row };
  };
  for (const now of [0, late.startMainAt - 1]) expect(entryAt(now)).toEqual(siteAt(late.startMainAt));
  expect(expeditionDepth(late, { y: siteAt(late.startMainAt).y })).toBe(0);
  expect(entryAt(late.startMainAt + 3 * 86400)).toEqual(siteAt(late.startMainAt + 3 * 86400));
  for (const now of [late.endAt, late.endAt + 86400]) expect(entryAt(now)).toEqual(siteAt(late.endAt - 1));
  vi.restoreAllMocks();
});

it("keeps a full-width home namespace distinct from its trait template", () => {
  const home = 0x0100000000000001n;
  expect(entityHomeNamespace(home)).toBe(0x01000000);
  expect(entityHomeNamespace(3)).toBe(3);
  expect(() => entityHomeNamespace(Number(home))).toThrow("Unsafe");
  vi.spyOn(timestamp, "getBlockTimestamp").mockReturnValue({ currentBlockTimestamp: dayStart(0) } as never);
  expect(structureMapPosition(storeWith(expeditionRules), { ...structure(), entity_id: home } as never)).toEqual({
    x: (0x01000000 - 1) * rules.spacing + rules.spacing / 2,
    y: rules.spacing / 2,
    alt: false,
  });
  vi.restoreAllMocks();
});

it("resolves the camera layer from expedition bands and shared Deep rules", () => {
  const withoutDeep = storeWith(expeditionRules);
  const deepRules = { game_id: 7, ring_spacing: 1, growth: [], edge_rings: 1 };
  const withDeep = storeWith({ ...expeditionRules, DeepRules: deepRules });
  expect(hasSharedDeep(null, 7)).toBe(false);
  expect(hasSharedDeep(withoutDeep, 7)).toBe(false);
  expect(hasSharedDeep(withDeep, 7)).toBe(true);
  expect(cameraLayer(null, null, 7, { col: 5, row: 15, alt: false })).toBe(0);
  expect(cameraLayer(rules, null, 7, null)).toBe(0);
  for (const row of [-1, -rules.spacing, -4 * rules.spacing, Number.NaN]) {
    expect(expeditionDepth(rules, { y: row })).toBe(0);
    expect(cameraLayer(rules, withoutDeep, 7, { col: 5, row, alt: false })).toBe(0);
    expect(cameraLayer(rules, withDeep, 7, { col: 5, row, alt: false })).toBe(0);
  }
  expect(cameraLayer(rules, withoutDeep, 7, { col: 5, row: 0, alt: false })).toBe(0);
  expect(cameraLayer(rules, withoutDeep, 7, { col: 5, row: 5, alt: false })).toBe(0);
  expect(cameraLayer(rules, withoutDeep, 7, { col: 5, row: 15, alt: false })).toBe(1);
  expect(cameraLayer(rules, withoutDeep, 7, { col: 5, row: 25, alt: false })).toBe(2);
  expect(cameraLayer(rules, withoutDeep, 7, { col: 5, row: 35, alt: false })).toBe(2);
  expect(cameraLayer(rules, withDeep, 7, { col: 5, row: 35, alt: false })).toBe(3);
  expect(cameraLayer(rules, withDeep, 7, { col: 5, row: 15, alt: true })).toBe(0);
});

it("keeps a step in its own region, as the contract's inside_region", () => {
  const grid = { spacing: 40 };
  const origin = { col: 2_147_483_695, row: 2_147_483_695 };
  const regionStart = 2_147_483_680;
  const at = (col: number, row: number, alt = false) => insideExpeditionRegion(grid, origin, { col, row, alt });
  expect([-1, 0, 39, 40].map((local) => at(regionStart + local, origin.row))).toEqual([false, true, true, false]);
  expect([-1, 0, 39, 40].map((local) => at(origin.col, regionStart + local))).toEqual([false, true, true, false]);
  expect(at(regionStart + 40 + 15, origin.row)).toBe(false);
  expect(at(origin.col, regionStart - 40 + 15)).toBe(false);
  expect(at(origin.col, origin.row, true)).toBe(false);
  expect(at(origin.col + 1, origin.row)).toBe(true);
});

describe("the Dark past a map's three rings", () => {
  const spacing = 200;
  const middle = (depth: number) => ({ col: 100, row: depth * spacing + 100 });
  const across = (depth: number, steps: number) => ({ ...middle(depth), col: middle(depth).col + steps });
  const season = {
    SettlementRules: { spacing },
    SliceRules: { day_unit_seconds: 14_400 },
    GameRegistry: { start_main_at: 0, scheduled_end_at: 1_000, end_at: 1_000, seed: 1n },
    RingRules: { growth_percent: 5 },
  };

  it("begins on the sixteenth step from the middle of the Surface, the Veil and the Hollow, and never in the Deep", () => {
    for (const depth of [0, 1, 2])
      expect([15, 16, 90].map((steps) => isInTheDark({ spacing }, across(depth, steps)))).toEqual([false, true, true]);
    expect(isInTheDark({ spacing }, across(3, 90))).toBe(false);
  });

  it("is near home up to the fifth step from the middle of the Surface, and nowhere below it", () => {
    expect([0, 1, 5, 6, 90].map((steps) => isNearHome({ spacing }, across(0, steps)))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    for (const depth of [1, 2, 3]) expect(isNearHome({ spacing }, across(depth, 1))).toBe(false);
  });

  it("previews only possible guards with the current spread, growth, shield and wipe risk", () => {
    const risk = (depth: number, steps: number, troops: number, army = 10000, opened = 0, shield = 0) => {
      const unit = RESOURCE_PRECISION_BIGINT;
      const store = storeWith({
        ...season,
        ExpeditionDark: { opened },
        PowerEffects: { shield: BigInt(shield) * unit },
        RingRules: {
          troops,
          spread_percent: 10,
          growth_percent: depth ? 10 : 5,
          discovery: { band_bps: steps > 5 ? 100 : 0, rift_bps: 0 },
        },
      });
      return ambushRisk(store, 7, across(depth, steps), {
        explorer_id: 1n,
        owner: 7n,
        troops: { count: BigInt(army) * unit },
      });
    };
    expect(risk(0, 5, 1000)).toBeUndefined();
    expect(risk(0, 6, 2000)).toEqual({ low: 360, high: 440, wipe: "none" });
    expect(risk(0, 11, 4000)).toEqual({ low: 720, high: 880, wipe: "none" });
    expect(risk(0, 16, 8000)).toEqual({ low: 1440, high: 1760, wipe: "none" });
    expect(risk(0, 6, 2000, 300)).toEqual({ low: 300, high: 300, wipe: "certain" });
    expect(risk(0, 6, 2000, 400)).toEqual({ low: 360, high: 400, wipe: "possible" });
    expect(risk(0, 6, 2000, 400, 0, 400)).toEqual({ low: 0, high: 40, wipe: "none" });
    expect(risk(1, 0, 8000)).toBeUndefined();
    expect(risk(2, 1, 8000)).toEqual({ low: 1440, high: 1760, wipe: "none" });
    expect(risk(2, 6, 4000)).toBeUndefined();
    expect(risk(2, 16, 16000, 10000, 2)).toEqual({ low: 3456, high: 4224, wipe: "none" });
    expect(risk(3, 16, 16000)).toBeUndefined();
  });

  it("scales each guard roll by the Warrior before rounding damage and checking for a wipe", () => {
    const ring = release.definition.settlement.rings.rules[0]![1]!;
    const risk = (blessed: boolean, cursed: boolean, count: bigint, troops = ring.troops) => {
      const store = storeWith({
        ...season,
        RingRules: { ...ring, troops },
        BoonRules: release.definition.economy.boons,
        HomeAspect: { aspect: 1 },
        BoonDay: { boon: blessed ? "Warrior" : null, banes: cursed ? [{ kind: "Warrior", sender: 2 }] : [] },
      });
      return ambushRisk(store, 7, across(0, 6), {
        explorer_id: 1n,
        owner: 7n,
        troops: { count: count * RESOURCE_PRECISION_BIGINT },
      });
    };
    expect(risk(false, true, 480n)).toEqual({ low: 414, high: 480, wipe: "possible" });
    expect(risk(false, true, 600n)).toEqual({ low: 414, high: 506, wipe: "none" });
    expect(risk(true, false, 400n)).toEqual({ low: 306, high: 374, wipe: "none" });
    expect(risk(true, false, 400n, 2003)).toEqual({ low: 306, high: 374, wipe: "none" });
    expect(risk(true, true, 400n)).toEqual({ low: 360, high: 400, wipe: "possible" });
  });

  it("only warns outside the Veil Dark on days with Archer guards", () => {
    const store = storeWith({
      ...season,
      GameRegistry: { ...season.GameRegistry, seed: 93n },
      RingRules: { troops: 2000, spread_percent: 10, growth_percent: 10 },
    });
    const army = { explorer_id: 1n, owner: 7n, troops: { count: 10000n * RESOURCE_PRECISION_BIGINT } };
    const risk = (day: number, steps: number) => ambushRisk(store, 7, across(4 * day + 1, steps), army);
    const warning = { low: 360, high: 440, wipe: "none" };
    for (const steps of [1, 6, 11]) {
      expect(risk(0, steps)).toBeUndefined();
      expect(risk(1, steps)).toEqual(warning);
    }
    expect(risk(1, 0)).toBeUndefined();
    for (const day of [0, 1]) expect(risk(day, 16)).toEqual(warning);
  });

  it("grows the next guards by the ring's percent for each tile opened there today", () => {
    const opened = storeWith({ ...season, ExpeditionDark: { opened: 7 } });
    expect(darkGrowthPercent(opened, 7, across(0, 16))).toBe(35);
    expect(darkGrowthPercent(storeWith(season), 7, across(0, 16))).toBe(0);
    expect(darkGrowthPercent(opened, 7, across(0, 15))).toBeUndefined();
  });
});

describe("the land under a region's mist", () => {
  const spacing = 100;
  const climate = {
    elevation_scale_bps: 10_000,
    moisture_scale_bps: 10_000,
    elevation_bias_bps: 10_000,
    moisture_bias_bps: 10_000,
    elevation_seed: 0,
    moisture_seed: 0,
  };
  const season = {
    SettlementRules: { spacing },
    SliceRules: { day_unit_seconds: 14_400, biome_climate_config: climate },
    GameRegistry: { start_main_at: 1_796_212_800n, scheduled_end_at: 1_799_092_800n, end_at: 1_799_092_800n, seed: 1n },
  };
  const explored: [col: number, row: number, biomeId: number][] = [
    [209_208_448, 7_054, 2],
    [209_208_447, 7_054, 3],
    [209_208_443, 7_044, 4],
    [209_208_442, 7_044, 5],
    [209_208_441, 7_048, 6],
    [209_208_440, 7_049, 7],
    [209_208_442, 7_041, 8],
    [209_208_440, 7_048, 9],
    [209_208_441, 7_050, 10],
    [209_208_442, 7_052, 11],
    [209_208_442, 7_053, 12],
    [209_208_441, 7_054, 13],
    [209_208_443, 7_056, 14],
    [209_208_444, 7_055, 15],
    [209_208_448, 6_848, 16],
  ];

  it("is what the chain recorded when those tiles were explored", () => {
    const store = storeWith(season);
    expect(explored.map(([col, row]) => expeditionLandAt(store, 1, { col, row, alt: false }))).toEqual(
      explored.map(([, , biomeId]) => BiomeIdToType[biomeId]),
    );
  });

  it("has a kind of day only on the Surface, from its first day and on the release that brings it", () => {
    const { startMainAt, dayUnitSeconds } = readExpeditionRules(storeWith(season), 1)!;
    const firstDay = nativeSurfaceLand.numbers.first_day - Math.floor(startMainAt / dayUnitSeconds);
    const landRelease = nativeReleaseConstants.SURFACE_LAND_RELEASE;
    const kindAt = (releaseId: number, mapDay: number, layer: number) =>
      surfaceClimateAt(storeWith({ ...season, GameRelease: { release_id: releaseId } }), 1, {
        col: 1_050,
        row: (mapDay * 4 + layer) * spacing + 57,
      })?.day;
    expect(kindAt(landRelease, firstDay, 0)).toEqual({
      number: nativeSurfaceLand.numbers.first_day,
      centre: { col: 1_050, row: firstDay * 4 * spacing + 50 },
    });
    expect(kindAt(landRelease - 1, firstDay, 0)).toBeUndefined();
    expect(kindAt(landRelease, firstDay - 1, 0)).toBeUndefined();
    expect([1, 2, 3].map((layer) => kindAt(landRelease, firstDay, layer))).toEqual([undefined, undefined, undefined]);
  });

  it("goes on to the region's last tile, is nothing on the other plane, and bare rock in the shared Deep", () => {
    const corner = { col: 209_208_400, row: 7_000, alt: false };
    expect(expeditionLandAt(storeWith(season), 1, corner)).not.toBeNull();
    expect(expeditionLandAt(storeWith(season), 1, { ...corner, alt: true })).toBeNull();
    const centre = deepCenter(spacing);
    const deepRules = { game_id: 1, ring_spacing: 1, growth: [], edge_rings: 1 };
    expect(expeditionLandAt(storeWith({ ...season, DeepRules: deepRules }), 1, { ...centre, alt: false })).toBe(
      BiomeType.Underground,
    );
  });
});

it("keeps the last day's armies and camps on the map once the season has ended", () => {
  const lastDay = dayOf(rules, rules.endAt - 1)!.index;
  for (const now of [rules.endAt - 1, rules.endAt, rules.endAt + 86_400]) {
    expect(isCurrentExpeditionArmy(rules, lastDay, now)).toBe(true);
    expect(isCurrentExpeditionArmy(rules, lastDay - 1, now)).toBe(false);
  }
});
