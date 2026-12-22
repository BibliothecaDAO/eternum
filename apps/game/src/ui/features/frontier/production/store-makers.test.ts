// @vitest-environment jsdom
import { expect, it } from "vitest";
import { frontierSeasonOnePreset } from "../../../../../../../config/source/frontier/season-one";

const { dayAtIndex, dayOf, readExpeditionRules, ResourceManager } = await import("@bibliothecadao/eternum");
const { nativeBaneConstants, nativeResearchConstants: research } = await import("@bibliothecadao/eternum/game-client");
const { BUILDINGS_CENTER, BuildingType, getNeighborHexes, ResourcesIds } = await import("@bibliothecadao/types");
const { researchedFact, researchRulesFact } = await import("@/ui/features/frontier/research/research-fixture");
const { dayEndScenario } = await import("@/lab/game/day-end-scenario");
const { buildingsMake, castleLabor, storeMakerLines } = await import("./store-makers");
const { readBuildOptions } = await import("../build/build-options");
const { readRealmStore } = await import("../realm-stores");
const { formatRate } = await import("@bibliothecadao/types");

const realm = () => {
  const { store, startsAt } = dayEndScenario();
  return { store, row: store.require("Structure", { game_id: 1, entity_id: 7 }), now: startsAt };
};

const firstBaneDay = (store: ReturnType<typeof realm>["store"]) =>
  dayAtIndex(readExpeditionRules(store, 1)!, frontierSeasonOnePreset.banes.quietDays).start + 60;

const ashFallToday = (store: ReturnType<typeof realm>["store"], now: number) => {
  const day = dayOf(readExpeditionRules(store, 1)!, now)!.index;
  store.applyFacts([
    { model: "HomeAspect", key: "0xa01", value: { game_id: 1, home: 7, aspect: 2 } },
    ...(day > 0
      ? [{ model: "AspectActivity", key: "0xa02", value: { game_id: 1, aspect: 2, day: day - 1, active: 5 } }]
      : []),
    {
      model: "BaneRules",
      key: "0xa03",
      value: {
        game_id: 1,
        chance_step: frontierSeasonOnePreset.banes.chanceStep,
        quorum_percent: 40,
        beast_percent: 150,
        stamina_percent: 50,
        production_percent: 50,
        quest_counts: [3, 6, 9, 12, 20, 40, 60, 80, 2500, 6000, 10_000, 15_000],
      },
    },
    { model: "WorldBane", key: "0xa05", value: { game_id: 1, day, kind: nativeBaneConstants.ASH_FALL } },
    { model: "BaneProgress", key: "0xa06", value: { game_id: 1, aspect: 2, day, completed: 1, ended_at: 0 } },
  ] as never);
};

const surfaces = (bane: boolean, kind: "wheat" | "troops", category: number) => {
  const { store, row } = realm();
  const now = firstBaneDay(store);
  if (bane) ashFallToday(store, now);
  const reading = readRealmStore(store, row, readExpeditionRules(store, 1)!, kind, { now });
  const build = readBuildOptions(store, row, now)!.find((option) => option.category === category)!;
  const standing = new ResourceManager(store, 7).current(kind === "wheat" ? ResourcesIds.Wheat : ResourcesIds.Knight)!
    .production!.building_count;
  return {
    realmCard: formatRate(reading.perHour === undefined ? undefined : reading.perHour / 3_600),
    buildingPanel: formatRate(buildingsMake(store, row, category, now)!.perSecond),
    buildTimesStanding: formatRate(((build.effect as { perHour: number }).perHour * standing) / 3_600),
  };
};

it("gives the realm card, the building panel and Build one rate per store, cut alike while Ash Fall halves production", () => {
  expect(surfaces(false, "wheat", BuildingType.ResourceWheat)).toEqual({
    realmCard: "+19/min",
    buildingPanel: "+19/min",
    buildTimesStanding: "+19/min",
  });
  expect(surfaces(true, "wheat", BuildingType.ResourceWheat)).toEqual({
    realmCard: "+9.5/min",
    buildingPanel: "+9.5/min",
    buildTimesStanding: "+9.5/min",
  });
  expect(surfaces(false, "troops", BuildingType.ResourceKnightT1)).toEqual({
    realmCard: "+3.4/min",
    buildingPanel: "+3.4/min",
    buildTimesStanding: "+3.4/min",
  });
  expect(surfaces(true, "troops", BuildingType.ResourceKnightT1)).toEqual({
    realmCard: "+1.7/min",
    buildingPanel: "+1.7/min",
    buildTimesStanding: "+1.7/min",
  });
});

it("says on a store's card what makes its rate, the buildings and the castle, so the parts add up to it", () => {
  const { store, row, now } = realm();
  expect(storeMakerLines(store, row, ResourcesIds.Labor, now)).toEqual(["3 Workshops · +15/min", "Castle · +3.4/min"]);
  expect(storeMakerLines(store, row, ResourcesIds.Wheat, now)).toEqual(["3 Farms · +19/min"]);
  expect(storeMakerLines(store, row, ResourcesIds.Knight, now)).toEqual(["2 Barracks · +3.4/min"]);
  const stored = new ResourceManager(store, 7).current(ResourcesIds.Labor)!.production!.production_rate;
  expect((Number(stored) / 1e9) * 60).toBeCloseTo(3 * 3.36 * 1.5 + 1.68 * 2, 6);
  const knights = new ResourceManager(store, 7).current(ResourcesIds.Knight)!.production!.production_rate;
  expect(knights).toBe(56_000_000n);
  expect(buildingsMake(store, row, BuildingType.ResourceKnightT1, now)!.perSecond).toBeCloseTo(0.056, 9);
});

it("gives the realm card's labor as its Workshops and its City castle at its own level", () => {
  const { store, row, now } = realm();
  const card = readRealmStore(store, row, readExpeditionRules(store, 1)!, "labor", { now }).perHour! / 3_600;
  const workshops = buildingsMake(store, row, BuildingType.ResourceLabor, now)!.perSecond;
  expect(castleLabor(store, row, now)! * 60).toBeCloseTo(1.68 * 2, 6);
  expect(workshops + castleLabor(store, row, now)!).toBeCloseTo(card, 9);
  expect(formatRate(card)).toBe("+18/min");
});

it("says what all of a type's buildings make together for its card, with the realm's level of its research", () => {
  const { store, row, now } = realm();
  const farms = buildingsMake(store, row, BuildingType.ResourceWheat, now)!;
  expect(farms.perSecond * 60).toBeCloseTo(3 * 5.04 * 1.25, 6);
  expect(buildingsMake(store, row, BuildingType.RationsDepot, now)).toBeUndefined();
  store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 2)] as never);
  expect(buildingsMake(store, row, BuildingType.ResourceWheat, now)!.perSecond * 60).toBeCloseTo(3 * 5.04 * 1.5, 6);
});

it("raises only the kind the Doctrine picked, by its level", () => {
  const { store, row, now } = realm();
  const knights = buildingsMake(store, row, BuildingType.ResourceKnightT1, now)!.perSecond;
  store.applyFacts([
    researchRulesFact(),
    researchedFact(research.DOCTRINE_RESEARCH, 5),
    researchedFact(research.DOCTRINE_KIND, research.DOCTRINE_KNIGHTS),
  ] as never);
  expect(buildingsMake(store, row, BuildingType.ResourceKnightT1, now)!.perSecond).toBeCloseTo(knights * 1.5, 9);
  store.applyFacts([
    researchedFact(research.DOCTRINE_RESEARCH, 6),
    researchedFact(research.DOCTRINE_KIND, research.DOCTRINE_ARCHERS),
  ] as never);
  expect(buildingsMake(store, row, BuildingType.ResourceKnightT1, now)!.perSecond).toBeCloseTo(knights, 9);
});

it("counts each kind of nature place beside a Farm once in what the Farms make", () => {
  const { store, row, now } = realm();
  const [col, line] = BUILDINGS_CENTER as [number, number];
  const farm = getNeighborHexes(col, line)[4]!;
  const beyond = getNeighborHexes(col, line, 2)[4]!;
  const free = getNeighborHexes(farm.col, farm.row).filter(
    (plot) => ![...store.inGame("Building", 1)].some((b) => b.inner_col === plot.col && b.inner_row === plot.row),
  );
  const orchard = (plot: { col: number; row: number }, key: string) => ({
    model: "Building",
    key,
    value: {
      game_id: 1,
      structure_id: "7",
      inner_col: plot.col,
      inner_row: plot.row,
      category: BuildingType.Orchard,
      paused: false,
      labor_paid: "0",
    },
  });
  const farmsPerMinute = () => buildingsMake(store, row, BuildingType.ResourceWheat, now)!.perSecond * 60;
  const alone = farmsPerMinute();
  store.applyFacts([orchard(beyond, "0x1ac30")] as never);
  expect(farmsPerMinute()).toBeCloseTo(alone + 5.04 * 0.3, 6);
  expect(storeMakerLines(store, row, ResourcesIds.Wheat, now)).toEqual([
    `3 Farms · ${formatRate(farmsPerMinute() / 60)}`,
  ]);
  const other = free.find((plot) => plot.col !== beyond.col || plot.row !== beyond.row)!;
  const touchedByOther = getNeighborHexes(other.col, other.row).filter((plot) =>
    [3, 4, 5].some((index) => {
      const each = getNeighborHexes(col, line)[index]!;
      return each.col === plot.col && each.row === plot.row;
    }),
  ).length;
  store.applyFacts([orchard(other, "0x1ac31")] as never);
  expect(farmsPerMinute()).toBeCloseTo(alone + touchedByOther * 5.04 * 0.3, 6);
});
