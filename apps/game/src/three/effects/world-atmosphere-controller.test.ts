import { LAYER_PLACES } from "@bibliothecadao/types";
import { AmbientLight, Color, DirectionalLight, Fog, HemisphereLight, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { MIST_HEX } from "@/tokens";
import { mistColourOf } from "../terrain/terrain-mist-node";
import { WorldAtmosphereController } from "./world-atmosphere-controller";
import { WORLD_ATMOSPHERE_PRESETS } from "./world-atmosphere-presets";

function createFixture(noon?: "day" | "realmDay") {
  const scene = new Scene();
  scene.background = new Color(0x111111);

  const directionalLight = new DirectionalLight(0xffffff, 2);
  directionalLight.position.set(1, 2, 3);
  directionalLight.target.position.set(0, 0, 1);

  const hemisphereLight = new HemisphereLight(0xaaaaaa, 0xbbbbbb, 1.5);
  const ambientLight = new AmbientLight(0xcccccc, 0.5);
  const fog = new Fog(0x222222, 5, 50);

  const manager = new WorldAtmosphereController(scene, directionalLight, hemisphereLight, ambientLight, fog, noon);
  manager.params.progressSmoothing = 1;
  manager.params.sunPositionEasing = 1;
  manager.params.colorTransitionSpeed = 1;
  manager.params.transitionSmoothness = 0;

  return { manager, scene, directionalLight, hemisphereLight, ambientLight, fog };
}

function findMoonLight(scene: Scene, mainDirectionalLight: DirectionalLight): DirectionalLight | null {
  return (
    scene.children.find(
      (child): child is DirectionalLight => child instanceof DirectionalLight && child !== mainDirectionalLight,
    ) ?? null
  );
}

describe("WorldAtmosphereController", () => {
  it("warms the Castle at noon and shares the Surface night", () => {
    const realm = createFixture("realmDay");
    const surface = createFixture();
    for (const fixture of [realm, surface]) fixture.manager.update(50);
    expect(realm.directionalLight.color.getHex()).toBe(WORLD_ATMOSPHERE_PRESETS.realmDay.sunColor);
    expect(surface.directionalLight.color.getHex()).toBe(WORLD_ATMOSPHERE_PRESETS.day.sunColor);
    for (const fixture of [realm, surface]) fixture.manager.update(100);
    expect(readLighting(realm)).toEqual(readLighting(surface));
    realm.manager.dispose();
    surface.manager.dispose();
  });

  it("preserves the existing moonlit night underground regardless of game cycle or weather", () => {
    const fixture = createFixture();
    const expected = createFixture();
    const cameraTarget = new Vector3();
    fixture.directionalLight.castShadow = true;
    expected.directionalLight.castShadow = true;
    expected.manager.update(0, cameraTarget);
    fixture.manager.update(50, cameraTarget, { environment: "ethereal" });
    const underground = readLighting(fixture);
    expect(underground).toEqual(readLighting(expected));
    for (const progress of [10, 40, 50, 60, 90, 100]) {
      fixture.manager.update(progress, cameraTarget, { environment: "ethereal" });
      fixture.manager.applyWeatherModulation(1, 1, 1, 1);
      expect(readLighting(fixture)).toEqual(underground);
    }
    fixture.manager.dispose();
    expected.manager.dispose();
  });

  it.each([false, true])(
    "restores current world lighting and the prior shadow setting %s on leaving underground",
    (castsShadow) => {
      const fixture = createFixture();
      const expected = createFixture();
      fixture.directionalLight.castShadow = castsShadow;
      expected.directionalLight.castShadow = castsShadow;
      fixture.manager.params.colorTransitionSpeed = 0.02;
      fixture.manager.params.progressSmoothing = 0.02;
      fixture.manager.update(0);
      fixture.manager.update(50, undefined, { environment: "ethereal" });
      fixture.manager.update(50);
      expected.manager.update(0);
      expected.manager.update(50);
      expect(readLighting(fixture)).toEqual(readLighting(expected));
      fixture.manager.applyWeatherModulation(1, 1, 1, 0.2);
      expect(fixture.directionalLight.intensity).toBeGreaterThan(0);
      expect(fixture.hemisphereLight.intensity).not.toBe(expected.hemisphereLight.intensity);
      fixture.manager.dispose();
      expected.manager.dispose();
    },
  );

  it("fades each underground place into the same purple mist, with 35% of the day's light through it", () => {
    const places = Object.values(LAYER_PLACES).filter((place) => place !== null);
    const fogs = places.map((place) => {
      const fixture = createFixture();
      fixture.manager.update(50, new Vector3(), { environment: place, snap: true });
      const fog = fixture.fog.color.getHex();
      fixture.manager.dispose();
      const midday = new Color().setHex(WORLD_ATMOSPHERE_PRESETS.day.fogColor);
      expect(fog).toBe(mistColourOf(MIST_HEX.top).lerp(midday, 0.35).getHex());
      return fog;
    });
    expect(new Set(fogs).size).toBe(1);
  });

  it("darkens an underground place as the day turns to night", () => {
    const fogAt = (progress: number) => {
      const fixture = createFixture();
      fixture.manager.update(progress, new Vector3(), { environment: "deep", snap: true });
      const fog = fixture.fog.color.getHex();
      fixture.manager.dispose();
      return fog;
    };
    const night = new Color().setHex(WORLD_ATMOSPHERE_PRESETS.deepNight.fogColor);
    expect(fogAt(0)).toBe(mistColourOf(MIST_HEX.top).lerp(night, 0.35).getHex());
    expect(fogAt(0)).not.toBe(fogAt(50));
  });

  it("lets 35% of the night's moon into an underground place", () => {
    const moonAt = (environment: "world" | "deep") => {
      const fixture = createFixture();
      fixture.manager.update(0, new Vector3(), { environment, snap: true });
      const moon = findMoonLight(fixture.scene, fixture.directionalLight)?.intensity;
      fixture.manager.dispose();
      return moon;
    };
    expect(moonAt("world")).toBeCloseTo(0.95);
    expect(moonAt("deep")).toBeCloseTo(0.95 * 0.35);
  });

  it("turns the day red while the viewer's team is baned, and lifts it with a burst of light", () => {
    const now = vi.spyOn(performance, "now");
    const fixture = createFixture();
    const plain = createFixture();
    plain.manager.update(50);
    now.mockReturnValue(0);
    fixture.manager.update(50, undefined, { baned: true });
    expect((fixture.scene.background as Color).getHex()).toBe(
      new Color(0xb8d8f2).multiply(new Color(0xff7366)).getHex(),
    );
    now.mockReturnValue(1_000);
    fixture.manager.update(50, undefined, { baned: false });
    expect(fixture.directionalLight.intensity).toBeCloseTo(3 + 2);
    now.mockReturnValue(4_000);
    fixture.manager.update(50, undefined, { baned: false });
    expect(readLighting(fixture)).toEqual(readLighting(plain));
    now.mockRestore();
    fixture.manager.dispose();
    plain.manager.dispose();
  });

  it("applies visibility floors to low lighting inputs", () => {
    const fixture = createFixture();
    const managerWithLighting = fixture.manager as unknown as {
      updateLighting(colors: {
        skyColor: number;
        groundColor: number;
        sunColor: number;
        ambientColor: number;
        fogColor: number;
        hemisphereIntensity: number;
        sunIntensity: number;
        ambientIntensity: number;
        fogNear: number;
        fogFar: number;
      }): void;
    };

    managerWithLighting.updateLighting({
      skyColor: 0x111111,
      groundColor: 0x111111,
      sunColor: 0xffffff,
      ambientColor: 0xffffff,
      fogColor: 0x111111,
      hemisphereIntensity: 0.1,
      sunIntensity: 0.1,
      ambientIntensity: 0.1,
      fogNear: 1,
      fogFar: 2,
    });

    expect(fixture.ambientLight.intensity).toBe(0.48);
    expect(fixture.hemisphereLight.intensity).toBe(0.95);
    expect(fixture.directionalLight.intensity).toBe(1.55);
  });

  it("updates lighting and sun target using cycle progress and camera target", () => {
    const fixture = createFixture();
    const cameraTarget = new Vector3(10, 2, 30);

    fixture.manager.update(50, cameraTarget);

    expect(fixture.directionalLight.position.y).toBeGreaterThanOrEqual(0.5);
    expect(fixture.directionalLight.target.position.x).toBeCloseTo(10);
    expect(fixture.directionalLight.target.position.y).toBeCloseTo(2);
    expect(fixture.directionalLight.target.position.z).toBeCloseTo(30);
    expect((fixture.scene.background as Color).getHex()).not.toBe(0x111111);
  });

  it("keeps the key light's direction through the whole day, so shadows never sweep with the clock", () => {
    const fixture = createFixture();
    const cameraTarget = new Vector3(34, 2, -21);
    const directionAt = (progress: number) => {
      fixture.manager.update(progress, cameraTarget, { snap: true });
      return fixture.directionalLight.position.clone().sub(fixture.directionalLight.target.position).toArray();
    };
    const noon = directionAt(50);
    for (let progress = 0; progress <= 100; progress += 5) {
      directionAt(progress).forEach((component, axis) => expect(component).toBeCloseTo(noon[axis], 10));
    }
    // The day still dims and colours the key light.
    fixture.manager.update(0, cameraTarget, { snap: true });
    const midnight = fixture.directionalLight.intensity;
    fixture.manager.update(50, cameraTarget, { snap: true });
    expect(fixture.directionalLight.intensity).toBeGreaterThan(midnight);
  });

  it("bounds tower shadow length throughout the cycle using the actual light-target direction", () => {
    const fixture = createFixture();
    for (let progress = 0; progress <= 100; progress += 5) {
      fixture.manager.update(progress, new Vector3(34, 2, -21));
      const direction = fixture.directionalLight.position.clone().sub(fixture.directionalLight.target.position);
      const shadowLengthPerHeight = Math.hypot(direction.x, direction.z) / direction.y;
      expect(shadowLengthPerHeight).toBeLessThanOrEqual(1);
    }
  });

  // Owner, 28 October 2026: "weird lighting on the realm buildings ?". The camera looks down the board from +z.
  it("lights the walls and roofs turned to the camera, by day and by night", () => {
    const fixture = createFixture();
    const moonLight = findMoonLight(fixture.scene, fixture.directionalLight)!;
    const towardLight = (light: DirectionalLight) => light.position.clone().sub(light.target.position).normalize();
    const wallFacingCamera = new Vector3(0, 0, 1);
    const roofFacingCamera = new Vector3(0, 1, 1).normalize();
    for (const progress of [50, 90]) {
      fixture.manager.update(progress, new Vector3(34, 2, -21), { snap: true });
      for (const light of [fixture.directionalLight, moonLight]) {
        expect(towardLight(light).dot(wallFacingCamera)).toBeGreaterThan(0.5);
        expect(towardLight(light).dot(roofFacingCamera)).toBeGreaterThan(0.85);
      }
    }
  });

  it("snaps the first update to the requested daylight phase instead of fading in from night", () => {
    const fixture = createFixture();
    fixture.manager.params.progressSmoothing = 0.02;
    fixture.manager.params.colorTransitionSpeed = 0.02;

    fixture.manager.update(50);

    expect((fixture.scene.background as Color).getHex()).toBe(0xb8d8f2);
    expect(fixture.ambientLight.intensity).toBeCloseTo(0.62);
    expect(fixture.hemisphereLight.intensity).toBeCloseTo(1.9);
    expect(fixture.directionalLight.intensity).toBeCloseTo(3.0);
  });

  it("snaps forced debug time previews even when live-cycle smoothing is slow", () => {
    const fixture = createFixture();
    fixture.manager.params.progressSmoothing = 0.02;
    fixture.manager.params.colorTransitionSpeed = 0.02;

    fixture.manager.update(0);
    fixture.manager.update(50, undefined, { snap: true });

    expect((fixture.scene.background as Color).getHex()).toBe(0xb8d8f2);
    expect(fixture.ambientLight.intensity).toBeCloseTo(0.62);
    expect(fixture.directionalLight.position.y).toBeCloseTo(13);
  });

  it("enables a cool moon key light at night while keeping it off during day", () => {
    const fixture = createFixture();
    const moonLight = findMoonLight(fixture.scene, fixture.directionalLight);

    expect(moonLight).not.toBeNull();

    fixture.manager.update(40);
    expect(moonLight!.intensity).toBe(0);

    fixture.manager.update(90, new Vector3(5, 1, 8));
    expect(moonLight!.intensity).toBeGreaterThan(0);
    expect(moonLight!.color.getHex()).not.toBe(0xffffff);
  });

  it("clamps cycle speed and maps time-of-day buckets", () => {
    const fixture = createFixture();

    fixture.manager.setCycleSpeed(999);
    expect(fixture.manager.params.cycleSpeed).toBe(10);
    fixture.manager.setCycleSpeed(0);
    expect(fixture.manager.params.cycleSpeed).toBe(0.1);

    expect(fixture.manager.getTimeOfDay(5)).toBe("Night");
    expect(fixture.manager.getTimeOfDay(20)).toBe("Dawn");
    expect(fixture.manager.getTimeOfDay(40)).toBe("Morning");
    expect(fixture.manager.getTimeOfDay(50)).toBe("Day");
    expect(fixture.manager.getTimeOfDay(60)).toBe("Day");
    expect(fixture.manager.getTimeOfDay(70)).toBe("Dusk");
    expect(fixture.manager.getTimeOfDay(80)).toBe("Dusk");
    expect(fixture.manager.getTimeOfDay(90)).toBe("Evening");
  });

  it("restores original lighting state when disabled", () => {
    const fixture = createFixture();

    fixture.manager.update(37.5, new Vector3(5, 1, 5));
    expect(fixture.directionalLight.intensity).not.toBe(2);
    fixture.fog.near = 18;
    fixture.fog.far = 72;

    fixture.manager.setEnabled(false);

    expect(fixture.directionalLight.intensity).toBe(2);
    expect(fixture.directionalLight.position.x).toBeCloseTo(1);
    expect(fixture.directionalLight.position.y).toBeCloseTo(2);
    expect(fixture.directionalLight.position.z).toBeCloseTo(3);
    expect(fixture.hemisphereLight.intensity).toBe(1.5);
    expect(fixture.ambientLight.intensity).toBe(0.5);
    expect((fixture.scene.background as Color).getHex()).toBe(0x111111);
    expect(fixture.fog.near).toBe(18);
    expect(fixture.fog.far).toBe(72);
  });

  it("caps weather modulation while preserving the sunlight readability floor and camera fog range", () => {
    const fixture = createFixture();

    fixture.manager.update(37.5);
    const beforeSun = fixture.directionalLight.intensity;
    const beforeSky = (fixture.scene.background as Color).clone();
    const beforeHemisphere = fixture.hemisphereLight.intensity;
    const beforeAmbient = fixture.ambientLight.intensity;
    const beforeFogNear = fixture.fog.near;
    const beforeFogFar = fixture.fog.far;
    const beforeFogColor = fixture.fog.color.clone();

    fixture.manager.applyWeatherModulation(1, 1, 1, 0.22);

    expect(fixture.directionalLight.intensity).toBeLessThan(beforeSun);
    expect(fixture.directionalLight.intensity).toBeCloseTo(Math.max(1.55, beforeSun * 0.8));
    expect(fixture.hemisphereLight.intensity).toBeGreaterThan(beforeHemisphere);
    expect(fixture.ambientLight.intensity).toBeGreaterThan(beforeAmbient);
    expect((fixture.scene.background as Color).getHex()).toBe(beforeSky.multiplyScalar(0.76).getHex());
    expect(fixture.fog.color.getHex()).toBe(beforeFogColor.lerp(new Color(0x606880), 0.38).getHex());
    expect(fixture.fog.near).toBe(beforeFogNear);
    expect(fixture.fog.far).toBe(beforeFogFar);
  });

  it("does not overwrite camera-owned fog near and far during the atmosphere update", () => {
    const fixture = createFixture();
    fixture.fog.near = 24;
    fixture.fog.far = 81;

    fixture.manager.update(12.5, new Vector3(2, 1, 4));

    expect(fixture.fog.near).toBe(24);
    expect(fixture.fog.far).toBe(81);
  });

  it("applyWeatherModulation does not compound — calling twice without update yields same sky color", () => {
    const fixture = createFixture();

    fixture.manager.update(37.5);

    fixture.manager.applyWeatherModulation(0.5, 0, 0);
    const skyAfterFirst = (fixture.scene.background as Color).clone();

    // Call again WITHOUT update() in between - should NOT darken further
    fixture.manager.applyWeatherModulation(0.5, 0, 0);
    const skyAfterSecond = (fixture.scene.background as Color).clone();

    expect(skyAfterSecond.getHex()).toBe(skyAfterFirst.getHex());
  });

  it("weather modulation does not compound across sky, fog, light, or rim values", () => {
    const fixture = createFixture();
    const moonLight = findMoonLight(fixture.scene, fixture.directionalLight);

    fixture.manager.update(0);

    fixture.manager.applyWeatherModulation(1, 1, 1, 0.22);
    const first = {
      ambient: fixture.ambientLight.intensity,
      fog: fixture.fog.color.getHex(),
      hemisphere: fixture.hemisphereLight.intensity,
      rim: moonLight?.intensity,
      sky: (fixture.scene.background as Color).getHex(),
      sun: fixture.directionalLight.intensity,
    };

    fixture.manager.applyWeatherModulation(1, 1, 1, 0.22);

    expect(fixture.ambientLight.intensity).toBe(first.ambient);
    expect(fixture.fog.color.getHex()).toBe(first.fog);
    expect(fixture.hemisphereLight.intensity).toBe(first.hemisphere);
    expect(moonLight?.intensity).toBe(first.rim);
    expect((fixture.scene.background as Color).getHex()).toBe(first.sky);
    expect(fixture.directionalLight.intensity).toBe(first.sun);
  });

  it("sky and fog color recover when weather modulation clears", () => {
    const fixture = createFixture();

    fixture.manager.update(37.5);
    const skyBeforeWeather = (fixture.scene.background as Color).getHex();
    const fogBeforeWeather = fixture.fog.color.getHex();

    fixture.manager.applyWeatherModulation(0.8, 0.8, 0);
    const skyDuringWeather = (fixture.scene.background as Color).getHex();
    const fogDuringWeather = fixture.fog.color.getHex();
    expect(skyDuringWeather).not.toBe(skyBeforeWeather);
    expect(fogDuringWeather).not.toBe(fogBeforeWeather);

    fixture.manager.applyWeatherModulation(0, 0, 0);
    const skyAfterRecovery = (fixture.scene.background as Color).getHex();
    const fogAfterRecovery = fixture.fog.color.getHex();
    expect(skyAfterRecovery).toBe(skyBeforeWeather);
    expect(fogAfterRecovery).toBe(fogBeforeWeather);
  });

  it("applyWeatherModulation with skyDarkness=0 does not modify sky color", () => {
    const fixture = createFixture();

    fixture.manager.update(37.5);
    const skyBefore = (fixture.scene.background as Color).getHex();

    fixture.manager.applyWeatherModulation(0, 0, 0);
    const skyAfter = (fixture.scene.background as Color).getHex();

    expect(skyAfter).toBe(skyBefore);
  });

  it("applies weather fill without accumulating across repeated updates", () => {
    const fixture = createFixture();
    fixture.manager.update(37.5);
    const baseAmbient = fixture.ambientLight.intensity;
    const baseHemisphere = fixture.hemisphereLight.intensity;

    for (let frame = 0; frame < 10; frame++) {
      fixture.manager.applyWeatherModulation(0.2, 0.2, 0.2, 0.22);
      expect(fixture.ambientLight.intensity).toBeCloseTo(baseAmbient + 0.22);
      expect(fixture.hemisphereLight.intensity).toBeCloseTo(baseHemisphere + 0.22);
    }
    fixture.manager.update(37.5);
    expect(fixture.ambientLight.intensity).toBeCloseTo(baseAmbient);
    expect(fixture.hemisphereLight.intensity).toBeCloseTo(baseHemisphere);
  });

  it("is idempotent on dispose", () => {
    const fixture = createFixture();
    const managerWithRestore = fixture.manager as unknown as { restoreOriginalLighting: () => void };
    const restoreSpy = vi.spyOn(managerWithRestore, "restoreOriginalLighting");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    fixture.manager.dispose();
    fixture.manager.dispose();

    expect(restoreSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith("WorldAtmosphereController already disposed, skipping cleanup");
  });
});

function readLighting(fixture: ReturnType<typeof createFixture>) {
  const rim = findMoonLight(fixture.scene, fixture.directionalLight)!;
  return {
    sun: fixture.directionalLight.intensity,
    sunColor: fixture.directionalLight.color.getHex(),
    sunPosition: fixture.directionalLight.position.toArray(),
    sunTarget: fixture.directionalLight.target.position.toArray(),
    castsShadow: fixture.directionalLight.castShadow,
    rim: rim.intensity,
    rimPosition: rim.position.toArray(),
    ambient: fixture.ambientLight.intensity,
    ambientColor: fixture.ambientLight.color.getHex(),
    hemisphere: fixture.hemisphereLight.intensity,
    sky: fixture.hemisphereLight.color.getHex(),
    ground: fixture.hemisphereLight.groundColor.getHex(),
    background: (fixture.scene.background as Color).getHex(),
    fog: fixture.fog.color.getHex(),
  };
}

it("lets the biome lab disable the moon through weather updates", () => {
  const fixture = createFixture();
  const moon = findMoonLight(fixture.scene, fixture.directionalLight)!;
  fixture.manager.update(0);
  expect(moon.position.y - moon.target.position.y).toBeGreaterThanOrEqual(10);
  fixture.manager.params.moonEnabled = false;
  fixture.manager.update(0);
  fixture.manager.applyWeatherModulation(1, 1, 1);
  expect(moon.intensity).toBe(0);
  fixture.manager.params.moonEnabled = true;
  fixture.manager.update(0);
  expect(moon.intensity).toBeCloseTo(0.95);
});

it("eases progress smoothly across day rollover without snapping and exposes shownProgress", () => {
  const fixture = createFixture();
  fixture.manager.params.progressSmoothing = 0.05;
  fixture.manager.params.colorTransitionSpeed = 0.05;
  fixture.manager.update(66.67);
  expect(fixture.manager.shownProgress).toBeCloseTo(66.67, 2);
  fixture.manager.update(33.33);
  expect(fixture.manager.shownProgress).toBeGreaterThan(60);
  expect(fixture.manager.shownProgress).toBeLessThan(66.67);
  fixture.manager.dispose();
});
