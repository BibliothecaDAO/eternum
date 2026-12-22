import { RealmLevels } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { type AmbiencePlace, type BedLevels, frontierBeds, stepBedLevels } from "./frontier-ambience-rule";

// The owner's table (brief 2026-12-12), written out here rather than read from the rule.
const SUNNY = { rainIntensity: 0, stormIntensity: 0 };
const CLOUDY = SUNNY;
const RAIN = { rainIntensity: 0.7, stormIntensity: 0 };
const STORM = { rainIntensity: 1, stormIntensity: 1 };

const realm = (realmLevel: RealmLevels | null): AmbiencePlace => ({ area: "realm", hour: null, realmLevel });
const on = (area: AmbiencePlace["area"], hour: AmbiencePlace["hour"] = null): AmbiencePlace => ({
  area,
  hour,
  realmLevel: null,
});
const asObject = (levels: BedLevels) => Object.fromEntries(levels);
const ALL_DAY: AmbiencePlace["hour"][] = ["first", null, "last"];

describe("Frontier's beds, by place", () => {
  it.each([
    [RealmLevels.Settlement, "ambient.frontier.realm.settlement"],
    [RealmLevels.City, "ambient.frontier.realm.city"],
    [RealmLevels.Kingdom, "ambient.frontier.realm.kingdom"],
    [RealmLevels.Empire, "ambient.frontier.realm.empire"],
  ])("the Realm board of level %s plays %s all day", (level, bed) => {
    for (const hour of nonEmpty(ALL_DAY)) {
      expect(asObject(frontierBeds({ ...realm(level), hour }, SUNNY))).toEqual({ [bed]: 1 });
    }
  });

  it("the Realm board plays nothing until it has read its realm's level", () => {
    expect(asObject(frontierBeds(realm(null), SUNNY))).toEqual({});
  });

  it.each([
    ["surface", "ambient.frontier.surface"],
    ["veil", "ambient.frontier.veil"],
    ["hollow", "ambient.frontier.hollow"],
  ] as const)("the %s plays %s all day", (area, bed) => {
    for (const hour of nonEmpty(ALL_DAY)) {
      expect(asObject(frontierBeds(on(area, hour), SUNNY))).toEqual({ [bed]: 1 });
    }
  });

  it("the Deep plays its hum all day but the day's last hour, which has its own bed instead", () => {
    expect(asObject(frontierBeds(on("deep", "first"), SUNNY))).toEqual({ "ambient.frontier.deep": 1 });
    expect(asObject(frontierBeds(on("deep", null), SUNNY))).toEqual({ "ambient.frontier.deep": 1 });
    expect(asObject(frontierBeds(on("deep", "last"), SUNNY))).toEqual({ "ambient.frontier.deep.last_hour": 1 });
  });

  it("plays nothing once there is no place: Frontier's music is gone", () => {
    expect(asObject(frontierBeds(null, STORM))).toEqual({});
  });
});

describe("Frontier's beds, by weather", () => {
  it("sunny and cloudy add nothing", () => {
    expect([...frontierBeds(on("surface"), SUNNY).keys()]).toEqual(["ambient.frontier.surface"]);
    expect([...frontierBeds(on("surface"), CLOUDY).keys()]).toEqual(["ambient.frontier.surface"]);
  });

  it("rain plays at its level on every layer, the Deep and the Realm board included", () => {
    for (const place of [realm(RealmLevels.City), on("surface"), on("veil"), on("hollow"), on("deep")]) {
      expect(frontierBeds(place, RAIN).get("ambient.frontier.rain")).toBe(1);
      expect(frontierBeds(place, RAIN).size).toBe(2);
    }
  });

  it("a storm layers its own bed over the rain everywhere but the Deep, which has its own storm", () => {
    for (const place of [realm(RealmLevels.Empire), on("surface"), on("veil"), on("hollow")]) {
      expect(asObject(frontierBeds(place, STORM))).toMatchObject({
        "ambient.frontier.rain": 1,
        "ambient.frontier.storm": 1,
      });
      expect(frontierBeds(place, STORM).size).toBe(3);
    }
    expect(asObject(frontierBeds(on("deep", "last"), STORM))).toEqual({
      "ambient.frontier.deep.last_hour": 1,
      "ambient.frontier.rain": 1,
      "ambient.frontier.deep.storm": 1,
    });
  });

  it("rain rises with the rain to its level at the rain state's strength, and holds it through a storm", () => {
    const rainAt = (rainIntensity: number) =>
      frontierBeds(on("veil"), { rainIntensity, stormIntensity: 0 }).get("ambient.frontier.rain");
    expect(rainAt(0)).toBeUndefined();
    expect(rainAt(0.35)).toBeCloseTo(0.5, 10);
    expect(rainAt(0.7)).toBe(1);
    expect(rainAt(1)).toBe(1);
  });

  it("the storm layer follows the storm's strength to its level at full strength", () => {
    const stormAt = (stormIntensity: number) =>
      frontierBeds(on("hollow"), { rainIntensity: 1, stormIntensity }).get("ambient.frontier.storm");
    expect(stormAt(0)).toBeUndefined();
    expect(stormAt(0.25)).toBe(0.25);
    expect(stormAt(1)).toBe(1);
  });
});

describe("Frontier's beds, from one place to another", () => {
  const surface = frontierBeds(on("surface"), SUNNY);
  const veil = frontierBeds(on("veil"), SUNNY);

  it("a new area crossfades over 3 s: the old bed goes out as the new one comes in", () => {
    let levels = stepBedLevels(new Map(), surface, 10);
    expect(asObject(levels)).toEqual({ "ambient.frontier.surface": 1 });
    levels = stepBedLevels(levels, veil, 1.5);
    expect(levels.get("ambient.frontier.surface")).toBeCloseTo(0.5, 10);
    expect(levels.get("ambient.frontier.veil")).toBeCloseTo(0.5, 10);
    levels = stepBedLevels(levels, veil, 1.5);
    expect(asObject(levels)).toEqual({ "ambient.frontier.veil": 1 });
  });

  it("the Deep's last hour crossfades over 3 s at the hour", () => {
    let levels = stepBedLevels(new Map(), frontierBeds(on("deep", null), SUNNY), 10);
    const lastHour = frontierBeds(on("deep", "last"), SUNNY);
    levels = stepBedLevels(levels, lastHour, 1);
    expect(levels.get("ambient.frontier.deep")).toBeCloseTo(2 / 3, 10);
    expect(levels.get("ambient.frontier.deep.last_hour")).toBeCloseTo(1 / 3, 10);
    levels = stepBedLevels(levels, lastHour, 2);
    expect(asObject(levels)).toEqual({ "ambient.frontier.deep.last_hour": 1 });
  });

  it("the first bed comes in over the same 3 s, and every bed goes out over them when the place goes", () => {
    let levels = stepBedLevels(new Map(), surface, 1);
    expect(levels.get("ambient.frontier.surface")).toBeCloseTo(1 / 3, 10);
    levels = stepBedLevels(levels, surface, 5);
    levels = stepBedLevels(levels, frontierBeds(null, SUNNY), 1.5);
    expect(levels.get("ambient.frontier.surface")).toBeCloseTo(0.5, 10);
    expect(asObject(stepBedLevels(levels, frontierBeds(null, SUNNY), 1.5))).toEqual({});
  });
});

// Which layer each bed sounds in, written out here: a layer sounds two beds at most, and so five in all.
const AREA_BEDS = [
  "ambient.frontier.realm.settlement",
  "ambient.frontier.realm.city",
  "ambient.frontier.realm.kingdom",
  "ambient.frontier.realm.empire",
  "ambient.frontier.surface",
  "ambient.frontier.veil",
  "ambient.frontier.hollow",
  "ambient.frontier.deep",
  "ambient.frontier.deep.last_hour",
];
const STORM_BEDS = ["ambient.frontier.storm", "ambient.frontier.deep.storm"];
const layerCounts = (levels: BedLevels) => {
  const beds = [...levels.keys()];
  return {
    area: beds.filter((bed) => AREA_BEDS.includes(bed)).length,
    storm: beds.filter((bed) => STORM_BEDS.includes(bed)).length,
    all: beds.length,
  };
};

describe("Frontier's beds, two a layer at most", () => {
  /** Steps of `seconds` toward `place` in a full storm, from `levels`, each step's levels kept. */
  const walk = (levels: BedLevels, place: AmbiencePlace, steps: number, seconds: number) =>
    Array.from({ length: steps }, () => (levels = stepBedLevels(levels, frontierBeds(place, STORM), seconds)));

  it("Hollow to the Deep in a storm crossfades both layers, five beds at most, then Veil before it ends drops the quieter", () => {
    const settled = stepBedLevels(new Map(), frontierBeds(on("hollow"), STORM), 10);
    const intoDeep = walk(settled, on("deep"), 10, 0.1);
    const intoVeil = walk(intoDeep.at(-1)!, on("veil"), 40, 0.1);

    for (const levels of nonEmpty([...intoDeep, ...intoVeil])) {
      expect(layerCounts(levels).area).toBeLessThanOrEqual(2);
      expect(layerCounts(levels).storm).toBeLessThanOrEqual(2);
      expect(layerCounts(levels).all).toBeLessThanOrEqual(5);
    }
    expect(layerCounts(intoDeep.at(-1)!)).toEqual({ area: 2, storm: 2, all: 5 });
    // One second in, Hollow at 2/3 is the louder leaving bed: the Deep, at 1/3, leaves at once and Hollow fades on.
    expect(intoDeep.at(-1)!.get("ambient.frontier.hollow")).toBeCloseTo(2 / 3, 10);
    expect([...intoVeil[0].keys()].filter((bed) => AREA_BEDS.includes(bed))).toEqual([
      "ambient.frontier.hollow",
      "ambient.frontier.veil",
    ]);
    expect(intoVeil[0].get("ambient.frontier.hollow")).toBeCloseTo(2 / 3 - 1 / 30, 10);
    expect(asObject(intoVeil.at(-1)!)).toEqual({
      "ambient.frontier.veil": 1,
      "ambient.frontier.rain": 1,
      "ambient.frontier.storm": 1,
    });
  });

  it("past the crossfade's middle the bed it was heading for is the louder, and the one it left leaves at once", () => {
    const settled = stepBedLevels(new Map(), frontierBeds(on("hollow"), SUNNY), 10);
    const halfway = stepBedLevels(settled, frontierBeds(on("deep"), SUNNY), 2);
    const turned = stepBedLevels(halfway, frontierBeds(on("veil"), SUNNY), 0.1);
    expect(turned.has("ambient.frontier.hollow")).toBe(false);
    expect(turned.get("ambient.frontier.deep")).toBeCloseTo(2 / 3 - 1 / 30, 10);
    expect(turned.get("ambient.frontier.veil")).toBeCloseTo(1 / 30, 10);
  });

  it("turning back to the bed a crossfade left brings it up again, the other going out: still two", () => {
    const settled = stepBedLevels(new Map(), frontierBeds(on("surface"), SUNNY), 10);
    const away = stepBedLevels(settled, frontierBeds(on("veil"), SUNNY), 1);
    const back = stepBedLevels(away, frontierBeds(on("surface"), SUNNY), 0.5);
    expect(back.get("ambient.frontier.surface")).toBeCloseTo(5 / 6, 10);
    expect(back.get("ambient.frontier.veil")).toBeCloseTo(1 / 6, 10);
    expect(layerCounts(back)).toEqual({ area: 2, storm: 0, all: 2 });
  });
});
