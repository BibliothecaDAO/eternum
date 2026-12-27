// @vitest-environment jsdom
import { expect, it } from "vitest";
import type { LabBoonDay } from "@/lab/game/boon-scenario";

const { dayAtIndex, readExpeditionRules, ResourceManager } = await import("@bibliothecadao/eternum");
const { nativeResearchConstants: research } = await import("@bibliothecadao/eternum/game-client");
const { BUILDINGS_CENTER, BuildingType, getNeighborHexes, ResourcesIds } = await import("@bibliothecadao/types");
const { researchedFact, researchRulesFact } = await import("@/ui/features/frontier/research/research-fixture");
const { boonDayFacts } = await import("@/lab/game/boon-scenario");
const { dayEndScenario } = await import("@/lab/game/day-end-scenario");
const { buildingsMake, castleLabor, storeMakerLines } = await import("./store-makers");
const { readBuildOptions } = await import("../build/build-options");
const { readRealmStore } = await import("../realm-stores");
const { formatRate } = await import("@bibliothecadao/types");

const realm = () => {
  const { store, startsAt } = dayEndScenario();
  return { store, row: store.require("Structure", { game_id: 1, entity_id: 7 }), now: startsAt };
};

const boonDay = (store: ReturnType<typeof realm>["store"]) => dayAtIndex(readExpeditionRules(store, 1)!, 3);

const giveToday = (store: ReturnType<typeof realm>["store"], today: LabBoonDay) =>
  store.applyFacts([
    { model: "HomeAspect", key: "0xa01", value: { game_id: 1, home: 7, aspect: 2 } },
    ...boonDayFacts(store, 2, 3, today),
  ] as never);

const surfaces = (today: LabBoonDay, kind: "wheat" | "troops", category: number) => {
  const { store, row } = realm();
  const now = boonDay(store).start + 60;
  giveToday(store, today);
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

it("gives the realm card, the building panel and Build one rate per store, moved alike by the Worker's Boon and Bane", () => {
  expect(surfaces({}, "wheat", BuildingType.ResourceWheat)).toEqual({
    realmCard: "+19/min",
    buildingPanel: "+19/min",
    buildTimesStanding: "+19/min",
  });
  expect(surfaces({ banes: [{ kind: "Worker", sender: 1 }] }, "wheat", BuildingType.ResourceWheat)).toEqual({
    realmCard: "+14/min",
    buildingPanel: "+14/min",
    buildTimesStanding: "+14/min",
  });
  expect(surfaces({ boon: "Worker" }, "wheat", BuildingType.ResourceWheat)).toEqual({
    realmCard: "+24/min",
    buildingPanel: "+24/min",
    buildTimesStanding: "+24/min",
  });
  expect(surfaces({}, "troops", BuildingType.ResourceKnightT1)).toEqual({
    realmCard: "+3.4/min",
    buildingPanel: "+3.4/min",
    buildTimesStanding: "+3.4/min",
  });
  expect(surfaces({ banes: [{ kind: "Worker", sender: 1 }] }, "troops", BuildingType.ResourceKnightT1)).toEqual({
    realmCard: "+2.5/min",
    buildingPanel: "+2.5/min",
    buildTimesStanding: "+2.5/min",
  });
});

it("says on a store's card what makes its rate, the buildings and the castle, so the parts add up to it", () => {
  const { store, row, now } = realm();
  expect(storeMakerLines(store, row, ResourcesIds.Labor, now)).toEqual([
    { line: "3 Workshops · +15/min" },
    { line: "Castle · +3.4/min", castle: true },
  ]);
  expect(storeMakerLines(store, row, ResourcesIds.Wheat, now)).toEqual([{ line: "3 Farms · +19/min" }]);
  expect(storeMakerLines(store, row, ResourcesIds.Knight, now)).toEqual([{ line: "2 Barracks · +3.4/min" }]);
  expect(readRealmStore(store, row, readExpeditionRules(store, 1)!, "labor", { now }).castleOnly).toBe(false);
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
  expect(castleLabor(store, row)! * 60).toBeCloseTo(1.68 * 2, 6);
  expect(workshops + castleLabor(store, row)!).toBeCloseTo(card, 9);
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

it("raises only the kind Training focus picked, by its level", () => {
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

it("adds the Worker's percent to Training focus's, and leaves the castle's labor alone", () => {
  const { store, row } = realm();
  const now = boonDay(store).start + 60;
  const make = (category: number) => buildingsMake(store, row, category, now)!.perSecond;
  giveToday(store, {});
  const [knights, labor, castle] = [
    make(BuildingType.ResourceKnightT1),
    readRealmStore(store, row, readExpeditionRules(store, 1)!, "labor", { now }).perHour!,
    castleLabor(store, row)! * 3_600,
  ];
  store.applyFacts([
    researchRulesFact(),
    researchedFact(research.DOCTRINE_RESEARCH, 5),
    researchedFact(research.DOCTRINE_KIND, research.DOCTRINE_KNIGHTS),
  ] as never);
  giveToday(store, { boon: "Worker" });
  expect(make(BuildingType.ResourceKnightT1)).toBeCloseTo(knights * 1.75, 9);
  expect(castleLabor(store, row)! * 3_600).toBeCloseTo(castle, 9);
  expect(readRealmStore(store, row, readExpeditionRules(store, 1)!, "labor", { now }).perHour!).toBeCloseTo(
    castle + (labor - castle) * 1.25,
    6,
  );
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
    { line: `3 Farms · ${formatRate(farmsPerMinute() / 60)}` },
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
