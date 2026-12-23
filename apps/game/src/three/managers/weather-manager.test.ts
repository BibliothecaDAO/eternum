import { Vector2 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeatherManager, WeatherType } from "./weather-manager";
function fixture() {
  const wind = {
    update: vi.fn(),
    getState: () => ({ direction: new Vector2(1, 0), effectiveSpeed: 0.5 }),
    dispose: vi.fn(),
  };
  return { manager: new WeatherManager(wind as any) };
}
afterEach(() => vi.restoreAllMocks());
describe("weather fronts", () => {
  it("keeps cloudy weather dry while changing lighting, and storm drives rain and lightning together", () => {
    const { manager } = fixture();
    manager.setWeather(WeatherType.CLOUDY);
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
    manager.update(0);
    expect(manager.getState()).toMatchObject({ windX: 0.5, windZ: 0 });
  });
});
