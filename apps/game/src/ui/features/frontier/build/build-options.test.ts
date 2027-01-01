import { resolveConstructionBuildability } from "@bibliothecadao/eternum/automation";
import { storeHolds, setBuildingCount, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research, nativeStructureConstants } from "@bibliothecadao/eternum/game-client";
import { BuildingType, message, RealmLevels, ResourcesIds } from "@bibliothecadao/types";
import { afterEach, describe, expect, it } from "vitest";
import { words } from "@/ui/design-system/kit/words";
import { nonEmpty } from "@/testing/non-empty";
import { researchedFact } from "@/ui/features/frontier/research/research-fixture";
import { HOUR, realmBoard } from "./build-fixture";
import { buildingName } from "./building-names";
import { readBuildOptions } from "./build-options";

afterEach(() => setBlockTimestampSource(null));

describe("Frontier's build options", () => {
  it("prices each building and says what it gives", () => {
    const { store, realm } = realmBoard();
    const options = new Map(readBuildOptions(store, realm, 350)!.map((option) => [option.category, option]));

    const farmASecond =
      Number(store.require("ResourceRule", { game_id: 1, resource_type: ResourcesIds.Wheat }).realm_rate) / 1e9;
    expect(options.get(BuildingType.ResourceWheat)?.effect).toEqual({
      kind: "produces",
      resource: ResourcesIds.Wheat,
      perHour: farmASecond * HOUR,
    });
    expect(options.get(BuildingType.ResourceLabor)?.effect).toMatchObject({ resource: ResourcesIds.Labor });
    expect((options.get(BuildingType.ResourceLabor)?.effect as { perHour: number }).perHour).toBeCloseTo(50, 0);
    expect(options.get(BuildingType.Pond)?.effect).toEqual({
      kind: "raises",
      line: words.raisesBeside("+20%", [buildingName(BuildingType.ResourceWheat)]),
    });
    expect(options.get(BuildingType.Pasture)?.effect).toEqual({
      kind: "raises",
      line: words.places.housed("+1% / +2% / +3%", 4),
    });
    expect(options.get(BuildingType.DonkeyStable)?.effect).toEqual({
      kind: "stores",
      holds: storeHolds(BuildingType.DonkeyStable),
      adds: 4000,
    });
    expect(options.has(BuildingType.Storehouse)).toBe(false);
    expect(options.has(BuildingType.WorkersHut)).toBe(false);
    expect(options.get(BuildingType.ResourceWheat)?.cost.length).toBeGreaterThan(0);
  });

  it("forecasts the realm's wheat once a building stands: a farm adds, a barracks takes none", () => {
    const { store, realm } = realmBoard();
    const options = new Map(readBuildOptions(store, realm, 350)!.map((option) => [option.category, option]));
    const farm = options.get(BuildingType.ResourceWheat)!;
    const barracks = options.get(BuildingType.ResourceKnightT1)!;
    expect(farm.wheat.change).toBeCloseTo((farm.effect as { perHour: number }).perHour, 3);
    expect(farm.wheat.after).toBeCloseTo(300 + farm.wheat.change, 3);
    expect(barracks.wheat.change).toBe(0);
    expect(barracks.wheat.after).toBeCloseTo(300, 3);
  });

  it("gives each level of Fields a quarter more output at no extra price", () => {
    const { store, realm } = realmBoard();
    const option = (category: BuildingType) =>
      readBuildOptions(store, realm, 350)!.find((candidate) => candidate.category === category)!;
    const farm = option(BuildingType.ResourceWheat);
    expect(farm.tier).toBe(1);
    store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 2)] as never);
    const farmAfter = option(BuildingType.ResourceWheat);
    expect(farmAfter.tier).toBe(2);
    expect((farmAfter.effect as { perHour: number }).perHour).toBeCloseTo(
      (farm.effect as { perHour: number }).perHour * 1.5,
      5,
    );
    expect(farmAfter.cost).toEqual(farm.cost);
  });

  it("offers every building the contract's table opens at a castle, and no other", () => {
    const { store, realm } = realmBoard();
    const opened = nativeStructureConstants.OPENS_AT_LEVELS.flatMap((level, index) =>
      level <= RealmLevels.Empire ? [{ category: index + 1, opensAt: level }] : [],
    );
    const offered = readBuildOptions(store, realm, 350)!.map(({ category, opensAt }) => ({ category, opensAt }));
    expect(offered.toSorted((a, b) => a.category - b.category)).toEqual(opened);
  });
});

it("opens repeatable Scout production at City without Barracks research", () => {
  const { store, realm } = realmBoard();
  const lodge = (level: number) =>
    readBuildOptions(store, { ...realm, base: { ...realm.base, level } }, 350)!.find(
      ({ category }) => category === BuildingType.ScoutsLodge,
    )!;
  expect(lodge(0).standing).toEqual({ level: 1 });
  expect(lodge(1).standing).toBe("open");
  expect(lodge(1).effect).toMatchObject({ kind: "produces", resource: ResourcesIds.Paladin });
  expect(lodge(1).tier).toBe(1);
});

it("opens every building at its own castle and at no castle before it", () => {
  const { store, realm } = realmBoard();
  for (const level of [RealmLevels.Settlement, RealmLevels.City, RealmLevels.Kingdom, RealmLevels.Empire])
    for (const { opensAt, standing } of nonEmpty(
      readBuildOptions(store, { ...realm, base: { ...realm.base, level } }, 350)!,
    ))
      expect(standing).toEqual(opensAt <= level ? "open" : { level: opensAt });
});

it("prices the next copy of a building counted past the first forty-eight kinds by the copies standing", () => {
  const { store, realm } = realmBoard();
  const armory = () => readBuildOptions(store, realm, 350)!.find(({ category }) => category === BuildingType.Armory)!;
  const [first] = armory().cost;
  store.applyFacts([
    {
      model: "StructureBuildingsMore",
      key: "0x79",
      value: {
        game_id: 1,
        entity_id: 7,
        packed_counts_4: setBuildingCount(BuildingType.Armory, [0n, 0n, 0n, 0n], 2)[3],
      },
    },
  ] as never);
  expect(armory().rise.standing).toBe(2);
  expect(armory().cost).toEqual([{ ...first, amount: first!.amount * 5 }]);
});

it.each([1, 2, 3, 4])("refuses Pastures at and above the rank limit of %i", (cap) => {
  const { store, realm } = realmBoard(cap - 1);
  const buildingType = BuildingType.Pasture;
  const verdict = (count: number) => {
    store.applyFacts([
      {
        model: "StructureBuildingsMore",
        key: "0x79",
        value: {
          game_id: 1,
          entity_id: 7,
          packed_counts_4: setBuildingCount(buildingType, [0n, 0n, 0n, 0n], count)[3],
        },
      },
    ] as never);
    return resolveConstructionBuildability({
      store,
      realm: realm.base,
      entityId: 7,
      buildingType,
      hasAvailableBuildingTile: false,
    });
  };
  expect(verdict(cap - 1).code).toBe("realm_full");
  const limit = {
    canSubmit: false,
    code: "pasture_limit",
    reason: message("construction.pasture_limit", { count: cap }),
  };
  expect(verdict(cap)).toEqual(limit);
  expect(verdict(cap + 1)).toEqual(limit);
});

it("shows the gains from each new research in Build", () => {
  const { store, realm } = realmBoard(RealmLevels.Empire);
  store.applyFacts([
    researchedFact(research.ARCHITECTURE_RESEARCH, 2),
    researchedFact(research.PACK_LOAD_RESEARCH, 1),
    researchedFact(research.TROOP_CAPACITY_RESEARCH, 1),
  ] as never);
  const options = new Map(readBuildOptions(store, realm, 350)!.map((option) => [option.category, option.effect]));
  const base = Number(store.require("BoardRules", { game_id: 1 }).empire_resource_cap);
  expect(options.get(BuildingType.DonkeyStable)).toEqual({
    kind: "stores",
    holds: storeHolds(BuildingType.DonkeyStable),
    adds: base / 2,
  });
  expect(options.get(BuildingType.ResourceKnightT1)).toMatchObject({ kind: "produces", storage: base / 10 });
  expect(options.get(BuildingType.Pond)).toEqual({
    kind: "raises",
    line: words.raisesBeside("+30%", [buildingName(BuildingType.ResourceWheat)]),
  });
});
