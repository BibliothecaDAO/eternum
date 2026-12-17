import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import {
  type AmbiencePlace,
  frontierBeds,
  stepBedLevels,
} from "@/ui/features/frontier/ambience/frontier-ambience-rule";
import { WeatherManager, WeatherType } from "./weather-manager";

const on = (area: AmbiencePlace["area"]): AmbiencePlace => ({ area, hour: null, realmLevel: null });

/**
 * A listener on the Surface, its beds settled in the weather as it stands: each call lets the game's own weather move
 * for some seconds and returns the rain and storm levels heard each second, stepped as they play.
 */
const listener = (weather: WeatherManager) => {
  let levels = frontierBeds(on("surface"), weather.getState());
  return (seconds: number) =>
    Array.from({ length: seconds }, () => {
      weather.update(1);
      levels = stepBedLevels(levels, frontierBeds(on("surface"), weather.getState()), 1);
      return { rain: levels.get("ambient.frontier.rain") ?? 0, storm: levels.get("ambient.frontier.storm") ?? 0 };
    });
};
const rises = (values: number[]) => nonEmpty(values).every((value, i) => i === 0 || value >= values[i - 1]);
const falls = (values: number[]) => nonEmpty(values).every((value, i) => i === 0 || value <= values[i - 1]);

describe("Frontier's weather beds, with the weather's own transitions", () => {
  it("rise as a storm arrives and fall as it leaves for clouds, down to silence", () => {
    const weather = new WeatherManager();
    weather.setWeather(WeatherType.CLOUDY);
    const listen = listener(weather);
    weather.transitionToWeather(WeatherType.STORM);
    const arriving = listen(45);
    expect(rises(arriving.map(({ rain }) => rain))).toBe(true);
    expect(rises(arriving.map(({ storm }) => storm))).toBe(true);
    expect(arriving.at(-1)).toEqual({ rain: 1, storm: 1 });

    weather.transitionToWeather(WeatherType.CLOUDY);
    const leaving = listen(45);
    expect(falls(leaving.map(({ rain }) => rain))).toBe(true);
    expect(falls(leaving.map(({ storm }) => storm))).toBe(true);
    expect(leaving.at(-1)).toEqual({ rain: 0, storm: 0 });
  });

  it("a storm easing to rain takes the storm layer down and keeps the rain", () => {
    const weather = new WeatherManager();
    weather.setWeather(WeatherType.STORM);
    const listen = listener(weather);
    weather.transitionToWeather(WeatherType.RAIN);
    const easing = listen(45);
    expect(falls(easing.map(({ storm }) => storm))).toBe(true);
    expect(nonEmpty(easing).every(({ rain }) => rain === 1)).toBe(true);
    expect(easing.at(-1)).toEqual({ rain: 1, storm: 0 });
  });
});
