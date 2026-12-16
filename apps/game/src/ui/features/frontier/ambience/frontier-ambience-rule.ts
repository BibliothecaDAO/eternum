import { RealmLevels } from "@bibliothecadao/types";
import type { FrontierArea } from "@/audio/config/playlists";
import type { SoundId } from "@/audio/config/registry";
import { TRACK_FADE_MS } from "@/audio/providers/music-router-state";
import type { WeatherState } from "@/three/managers/weather-manager";
import { RAIN_PEAK, STORM_PEAK } from "@/three/managers/weather-peaks";
import type { DayHour } from "../hud/day-clock";

/**
 * Where the player is, as the music reads it (frontier-pool.ts): the area in view and the day's hour, and on the Realm
 * board the level of the realm it shows, null until the board has read it.
 */
export interface AmbiencePlace {
  area: FrontierArea;
  hour: DayHour | null;
  realmLevel: RealmLevels | null;
}

export type AmbienceWeather = Pick<WeatherState, "rainIntensity" | "stormIntensity">;

/** The beds sounding, each at its level: a share of its registered volume, above 0 and at most 1. */
export type BedLevels = ReadonlyMap<SoundId, number>;

/** No bed wanted: once Frontier's music is gone, or the season is over. */
export const SILENCE: BedLevels = new Map();

/** A bed comes in or goes out whole over the music's crossfade, so a change of area crossfades as the music does. */
export const BED_FADE_SECONDS = TRACK_FADE_MS / 1000;

const REALM_BEDS = {
  [RealmLevels.Settlement]: "ambient.frontier.realm.settlement",
  [RealmLevels.City]: "ambient.frontier.realm.city",
  [RealmLevels.Kingdom]: "ambient.frontier.realm.kingdom",
  [RealmLevels.Empire]: "ambient.frontier.realm.empire",
} as const satisfies Record<RealmLevels, SoundId>;

const MAP_BEDS = {
  surface: "ambient.frontier.surface",
  veil: "ambient.frontier.veil",
  hollow: "ambient.frontier.hollow",
  deep: "ambient.frontier.deep",
} as const satisfies Record<Exclude<FrontierArea, "realm">, SoundId>;

const DEEP_LAST_HOUR_BED: SoundId = "ambient.frontier.deep.last_hour";
const RAIN_BED: SoundId = "ambient.frontier.rain";
const STORM_BED: SoundId = "ambient.frontier.storm";
const DEEP_STORM_BED: SoundId = "ambient.frontier.deep.storm";

/** The beds a layer may sound: one area bed, rain, and one storm layer. */
type BedLayer = "area" | "rain" | "storm";

const LAYER_OF = new Map<SoundId, BedLayer>([
  ...[...Object.values(REALM_BEDS), ...Object.values(MAP_BEDS), DEEP_LAST_HOUR_BED].map((bed): [SoundId, BedLayer] => [
    bed,
    "area",
  ]),
  [RAIN_BED, "rain"],
  [STORM_BED, "storm"],
  [DEEP_STORM_BED, "storm"],
]);

const layerOf = (bed: SoundId): BedLayer => {
  const layer = LAYER_OF.get(bed);
  if (!layer) throw new Error(`${bed} is not one of Frontier's beds`);
  return layer;
};

/** The area's bed, all day: the Realm board's by its realm's level, and the Deep's own in the day's last hour. */
const areaBed = ({ area, hour, realmLevel }: AmbiencePlace): SoundId | null => {
  if (area === "realm") return realmLevel === null ? null : REALM_BEDS[realmLevel];
  if (area === "deep" && hour === "last") return DEEP_LAST_HOUR_BED;
  return MAP_BEDS[area];
};

/** Rain reaches its level at the rain state's strength and holds it through a storm. */
const rainLevel = ({ rainIntensity }: AmbienceWeather) => Math.min(1, rainIntensity / RAIN_PEAK);

/** A storm's layer reaches its level at the storm's full strength. */
const stormLevel = ({ stormIntensity }: AmbienceWeather) => Math.min(1, stormIntensity / STORM_PEAK);

/**
 * The beds a place and weather sound, at most three: the area's, rain while it rains or storms (the Deep and the Realm
 * board included), and in a storm a storm layer over the rain, the Deep's own there. Sunny and cloudy add nothing.
 */
export const frontierBeds = (place: AmbiencePlace | null, weather: AmbienceWeather): BedLevels => {
  if (place === null) return SILENCE;
  const beds = new Map<SoundId, number>();
  const area = areaBed(place);
  if (area !== null) beds.set(area, 1);
  const rain = rainLevel(weather);
  if (rain > 0) beds.set(RAIN_BED, rain);
  const storm = stormLevel(weather);
  if (storm > 0) beds.set(place.area === "deep" ? DEEP_STORM_BED : STORM_BED, storm);
  return beds;
};

/** A level this close to its target is at it, so a bed fading out reaches silence rather than a rounding error. */
const LEVEL_TOLERANCE = 1e-9;

const moveToward = (from: number, to: number, step: number) => {
  if (Math.abs(to - from) <= step + LEVEL_TOLERANCE) return to;
  return from < to ? from + step : from - step;
};

/**
 * The beds no longer wanted that leave at once: in each layer, every one but the loudest, which fades on. A further
 * change before a crossfade ends so never stacks a third bed on a layer, and the one that leaves is the quieter, so the
 * layer's level jumps the least.
 */
const supersededBeds = (sounding: BedLevels, wanted: BedLevels): Set<SoundId> => {
  const leaving = [...sounding.keys()].filter((bed) => !wanted.has(bed));
  const loudest = new Map<BedLayer, SoundId>();
  for (const bed of leaving) {
    const current = loudest.get(layerOf(bed));
    if (current === undefined || sounding.get(bed)! > sounding.get(current)!) loudest.set(layerOf(bed), bed);
  }
  return new Set(leaving.filter((bed) => loudest.get(layerOf(bed)) !== bed));
};

/**
 * The levels `seconds` later: every bed moves toward its wanted level (silence for one not wanted) by at most a whole
 * level in a crossfade. A bed that comes or goes crossfades with the one it replaces, two a layer at most; rain and
 * storm, which the weather moves more slowly, follow it down as well as up. A bed that reaches silence stops sounding.
 */
export const stepBedLevels = (sounding: BedLevels, wanted: BedLevels, seconds: number): BedLevels => {
  const step = seconds / BED_FADE_SECONDS;
  const superseded = supersededBeds(sounding, wanted);
  const next = new Map<SoundId, number>();
  for (const bed of new Set([...sounding.keys(), ...wanted.keys()])) {
    if (superseded.has(bed)) continue;
    const level = moveToward(sounding.get(bed) ?? 0, wanted.get(bed) ?? 0, step);
    if (level > 0) next.set(bed, level);
  }
  return next;
};
