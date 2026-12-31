import { RealmLevels } from "@bibliothecadao/types";
import type { FrontierArea } from "@/audio/config/playlists";
import type { SoundId } from "@/audio/config/registry";
import { TRACK_FADE_MS } from "@/audio/providers/music-router-state";
import type { WeatherState } from "@/three/managers/weather-manager";

import type { DayHour } from "@/ui/features/frontier/hud/day-clock";

export interface AmbiencePlace {
  area: FrontierArea;
  hour: DayHour | null;
  realmLevel: RealmLevels | null;
}

export type AmbienceWeather = Pick<WeatherState, "rainIntensity" | "stormIntensity">;

export type BedLevels = ReadonlyMap<SoundId, number>;

export const SILENCE: BedLevels = new Map();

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

type BedLayer = "area" | "rain" | "storm";

const LAYER_OF = new Map<SoundId, BedLayer>([
  ...[...Object.values(REALM_BEDS), ...Object.values(MAP_BEDS), DEEP_LAST_HOUR_BED].map((bed): [SoundId, BedLayer] => [
    bed,
    "area",
  ]),
  [RAIN_BED, "rain"],
  [STORM_BED, "storm"],
]);

const layerOf = (bed: SoundId): BedLayer => {
  const layer = LAYER_OF.get(bed);
  if (!layer) throw new Error(`${bed} is not one of Frontier's beds`);
  return layer;
};

const areaBed = ({ area, hour, realmLevel }: AmbiencePlace): SoundId | null => {
  if (area === "realm") return realmLevel === null ? null : REALM_BEDS[realmLevel];
  if (area === "deep" && hour === "last") return DEEP_LAST_HOUR_BED;
  return MAP_BEDS[area];
};

const rainLevel = ({ rainIntensity }: AmbienceWeather) => Math.min(1, rainIntensity / 0.7);

const stormLevel = ({ stormIntensity }: AmbienceWeather) => Math.min(1, stormIntensity);

export const hasWeather = (place: AmbiencePlace | null) => place?.area === "surface" || place?.area === "realm";

export const frontierBeds = (place: AmbiencePlace | null, weather: AmbienceWeather): BedLevels => {
  if (place === null) return SILENCE;
  const beds = new Map<SoundId, number>();
  const area = areaBed(place);
  if (area !== null) beds.set(area, 1);
  if (!hasWeather(place)) return beds;
  const rain = rainLevel(weather);
  if (rain > 0) beds.set(RAIN_BED, rain);
  const storm = stormLevel(weather);
  if (storm > 0) beds.set(STORM_BED, storm);
  return beds;
};

const LEVEL_TOLERANCE = 1e-9;

const moveToward = (from: number, to: number, step: number) => {
  if (Math.abs(to - from) <= step + LEVEL_TOLERANCE) return to;
  return from < to ? from + step : from - step;
};

const supersededBeds = (sounding: BedLevels, wanted: BedLevels): Set<SoundId> => {
  const leaving = [...sounding.keys()].filter((bed) => !wanted.has(bed));
  const loudest = new Map<BedLayer, SoundId>();
  for (const bed of leaving) {
    const current = loudest.get(layerOf(bed));
    if (current === undefined || sounding.get(bed)! > sounding.get(current)!) loudest.set(layerOf(bed), bed);
  }
  return new Set(leaving.filter((bed) => loudest.get(layerOf(bed)) !== bed));
};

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
