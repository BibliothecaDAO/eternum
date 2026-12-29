import type GUI from "lil-gui";
import { frontAt, type WeatherPlace } from "./weather-front";
import {
  unbounded,
  weatherCentre,
  weatherTime,
  passage,
  rain,
  pollen,
  frost,
  heat,
  shade,
  gust,
  snow,
} from "../effects/weather-nodes";

export enum WeatherType {
  SUNNY = "sunny",
  CLOUDY = "cloudy",
  RAIN = "rainy",
  STORM = "stormy",
}

interface WeatherLighting {
  intensity: number;
  rainIntensity: number;
  stormIntensity: number;
  fogDensity: number;
  skyDarkness: number;
  sunOcclusion: number;
  ambientBoost: number;
}
export interface WeatherState extends WeatherLighting {
  strike?: { x: number; z: number; ageMs: number; index: number };
  windX: number;
  windZ: number;
  type: WeatherType;
}
const lighting = {
  [WeatherType.SUNNY]: {
    intensity: 0,
    rainIntensity: 0,
    stormIntensity: 0,
    fogDensity: 0,
    skyDarkness: 0,
    sunOcclusion: 0,
    ambientBoost: 0,
  },
  [WeatherType.CLOUDY]: {
    intensity: 0.45,
    rainIntensity: 0,
    stormIntensity: 0,
    fogDensity: 0.2,
    skyDarkness: 0.3,
    sunOcclusion: 0.5,
    ambientBoost: 0.12,
  },
  [WeatherType.RAIN]: {
    intensity: 0.7,
    rainIntensity: 0.7,
    stormIntensity: 0,
    fogDensity: 0.45,
    skyDarkness: 0.55,
    sunOcclusion: 0.75,
    ambientBoost: 0.16,
  },
  [WeatherType.STORM]: {
    intensity: 0.95,
    rainIntensity: 1,
    stormIntensity: 1,
    fogDensity: 0.6,
    skyDarkness: 0.75,
    sunOcclusion: 1,
    ambientBoost: 0.22,
  },
};

export class WeatherManager {
  private forced?: WeatherType;
  private readonly state: WeatherState = {
    ...lighting[WeatherType.SUNNY],
    windX: 0,
    windZ: 0,
    type: WeatherType.SUNNY,
  };
  update(seconds: number, place?: WeatherPlace, reducedMotion = false) {
    const { elapsed, progress, strength } =
      place && !this.forced ? frontAt(place, seconds) : { elapsed: 0, progress: 0, strength: 0 };
    const event = place?.event;
    weatherCentre.value.set(place?.x ?? 0, place?.z ?? 0);
    weatherTime.value = elapsed;
    unbounded.value = Number(place?.unbounded === true);
    passage.value = progress - 0.5;
    pollen.value = event === "veil" ? strength : 0;
    frost.value = event === "hollow" ? strength : 0;
    heat.value = event === "deep" ? strength : 0;
    shade.value = event === "shade" || event === "rain" || event === "snow" ? strength : 0;
    gust.value = event === "dust" ? strength * (1.1 + 0.5 * Math.sin(elapsed * 1.6)) : 0;
    snow.value = event === "snow" ? strength : 0;
    rain.value = event === "rain" ? strength : 0;
    if (this.forced) return;
    const falling = Math.max(0, (rain.value - 0.26) / 0.74);
    const storm = Math.max(0, (falling - 0.75) * 4);
    const offset = (elapsed % 20) - 10;
    const lightning = reducedMotion ? 0 : storm * Math.max(0, 1 - Math.abs(offset)) ** 2;
    const index = Math.floor(elapsed / 20);
    const strike =
      place && lightning > 0 && offset >= 0
        ? { x: place.x + (index % 2 ? 1.6 : -1.6), z: place.z - 0.5, ageMs: offset * 1000, index }
        : undefined;
    const wind = 0.15 + gust.value * 0.5 + shade.value * 0.45;
    Object.assign(this.state, {
      type:
        storm > 0.3
          ? WeatherType.STORM
          : falling > 0
            ? WeatherType.RAIN
            : shade.value > 0
              ? WeatherType.CLOUDY
              : WeatherType.SUNNY,
      intensity: shade.value * 0.3,
      rainIntensity: falling,
      stormIntensity: storm,
      strike,
      fogDensity: 0,
      skyDarkness: shade.value * 0.1,
      sunOcclusion: shade.value * 0.18,
      ambientBoost: shade.value * 0.04 + lightning * 0.12,
      windX: -wind,
      windZ: wind * 0.15,
    });
  }
  setWeather(type: WeatherType) {
    this.forced = type;
    Object.assign(this.state, lighting[type], { type, strike: undefined });
  }
  getState() {
    return this.state;
  }
  addGUIControls(folder: GUI) {
    const preview = { type: "auto" };
    folder
      .add(preview, "type", ["auto", ...Object.values(WeatherType)])
      .name("Weather")
      .onChange((value: WeatherType | "auto") => {
        if (value === "auto") this.forced = undefined;
        else this.setWeather(value);
      });
  }
}
