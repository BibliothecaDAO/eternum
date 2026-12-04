vi.mock("../utils/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/utils")>()),
  loadKtx2Texture: vi.fn(() => Promise.resolve(new Texture())),
  WORLD_HEX_SPACE: { positionForHex: () => new Vector3(), hexForPosition: () => ({ col: 0, row: 0 }) },
}));
import { AmbientLight, Color, DirectionalLight, Fog, HemisphereLight, Scene, Texture, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { WORLD_ATMOSPHERE_PRESETS } from "@/three/effects/world-atmosphere-presets";
import { WorldAtmosphereController } from "../effects/world-atmosphere-controller";
import { WeatherType } from "../managers/weather-manager";
vi.mock("../constants", () => ({ HEX_SIZE: 1 }));
import { WeatherLabRuntime } from "./weather-lab-runtime";
it("modulates day and night lighting through the same weather state while keeping fill readable", () => {
  const scene = new Scene();
  scene.background = new Color();
  const sun = new DirectionalLight(),
    hemi = new HemisphereLight(),
    ambient = new AmbientLight();
  const atmosphere = new WorldAtmosphereController(scene, sun, hemi, ambient, new Fog(0));
  const runtime = new WeatherLabRuntime(scene, sun, { target: new Vector3() });
  for (const phase of [0, 50]) {
    atmosphere.update(phase, undefined, { snap: true });
    runtime.setWeather(WeatherType.SUNNY);
    runtime.update(0, atmosphere);
    const clearSun = sun.intensity,
      clearAmbient = ambient.intensity;
    const moon = scene.children.find((light) => light instanceof DirectionalLight && light !== sun) as DirectionalLight;
    const clearMoon = moon.intensity;
    runtime.setWeather(WeatherType.CLOUDY);
    runtime.update(0, atmosphere);
    expect(sun.intensity).toBeLessThan(clearSun);
    expect(ambient.intensity).toBeGreaterThan(clearAmbient);
    // Clouds never dim the fill below what the phase's preset sets.
    expect(hemi.intensity).toBeGreaterThanOrEqual(
      WORLD_ATMOSPHERE_PRESETS[phase === 0 ? "deepNight" : "day"].hemisphereIntensity - 0.05,
    );
    if (phase === 0) expect(moon.intensity).toBeLessThan(clearMoon);
    else expect(moon.intensity).toBe(0);
  }
  runtime.dispose();
  atmosphere.dispose();
  vi.restoreAllMocks();
});
