import { expect, it } from "vitest";
import { WeatherManager, WeatherType } from "./weather-manager";
import { pollen, frost, heat, gust, snow, shade } from "../effects/weather-nodes";
import { frontAt, surfaceWeather, type WeatherPlace } from "./weather-front";

const site = { day: 0, col: 0, row: 0, x: 0, z: 0 };

it.each([
  ["veil", 90, pollen],
  ["hollow", 60, frost],
  ["deep", 120, heat],
] as const)("carries one %s front from calm to peak and back", (event, duration, amount) => {
  const manager = new WeatherManager();
  const place = { ...site, event };
  manager.update(0, place);
  expect(amount.value).toBe(0);
  manager.update(duration / 2, place);
  expect(amount.value).toBe(1);
  expect(manager.getState()).toMatchObject({ rainIntensity: 0, stormIntensity: 0, skyDarkness: 0 });
  manager.update(duration, place);
  expect([pollen.value, frost.value, heat.value]).toEqual([0, 0, 0]);
  manager.update(duration + 300 + duration / 2, place);
  expect(amount.value).toBe(1);
});

it("uses the same moment on a coast regardless of arrival and changes with day and place", () => {
  const coast: WeatherPlace = { ...site, event: "rain", day: 1, col: 1, row: 1 };
  expect(frontAt(coast, 29)).toEqual({ elapsed: 60, progress: 0.5, strength: 1 });
  expect(frontAt({ ...coast, day: 2 }, 29).elapsed).toBe(77);
  expect(frontAt({ ...coast, col: 2 }, 29).elapsed).toBe(71);
  const a = new WeatherManager(),
    b = new WeatherManager();
  a.update(0, coast);
  a.update(29, coast);
  b.update(29, coast);
  expect(a.getState()).toEqual(b.getState());
  expect(a.getState()).toMatchObject({ type: WeatherType.STORM, rainIntensity: 1, stormIntensity: 1 });
  a.update(29);
  expect(a.getState()).toMatchObject({ type: WeatherType.SUNNY, rainIntensity: 0 });
});

it("keeps the lab weather fixed", () => {
  const manager = new WeatherManager();
  manager.setWeather(WeatherType.CLOUDY);
  manager.update(10);
  expect(manager.getState()).toMatchObject({
    rainIntensity: 0,
    stormIntensity: 0,
    skyDarkness: 0.3,
    sunOcclusion: 0.5,
  });
  manager.setWeather(WeatherType.STORM);
  expect(manager.getState()).toMatchObject({
    rainIntensity: 1,
    stormIntensity: 1,
    sunOcclusion: 1,
    ambientBoost: 0.22,
  });
});

it("keeps passing dust off the three days with a cloud front", () => {
  const manager = new WeatherManager();
  manager.update(45, { ...site, event: "dust" });
  expect(gust.value).toBeGreaterThan(0.5);
  expect(shade.value).toBe(0);
  for (const event of ["rain", "shade", "snow"] as const) {
    manager.update(60, { ...site, event });
    expect([shade.value, gust.value, snow.value, manager.getState().rainIntensity]).toEqual([
      1,
      0,
      event === "snow" ? 1 : 0,
      event === "rain" ? 1 : 0,
    ]);
  }
  manager.update(120, { ...site, event: "snow" });
  expect([shade.value, gust.value, snow.value]).toEqual([0, 0, 0]);
});

it("keeps the same front when entering a Realm", () => {
  const day = { number: 124877, centre: { col: 5, row: 10 } };
  const coast = surfaceWeather(day, 1, { x: 10, z: 18 });
  const realm = surfaceWeather(day, 1, { x: 0, z: 0 });
  expect(coast.event).toBe("rain");
  expect(frontAt(realm, 45)).toEqual(frontAt(coast, 45));
});

it("carries a Blitz storm through reduced motion without the light pulse", () => {
  const manager = new WeatherManager();
  const place = surfaceWeather(undefined, 1, { x: 0, z: 0 });
  manager.update(39, place);
  const { ambientBoost, stormIntensity } = manager.getState();
  expect(stormIntensity).toBeGreaterThan(0);
  expect(manager.getState().strike).toEqual({ x: -1.6, z: -0.5, index: 2, ageMs: 0 });
  manager.update(39, place, true);
  expect(manager.getState().ambientBoost).toBeLessThan(ambientBoost);
  expect(manager.getState().stormIntensity).toBe(stormIntensity);
  expect(manager.getState().strike).toBeUndefined();
  manager.update(109, place);
  expect(manager.getState().type).toBe(WeatherType.SUNNY);
});
