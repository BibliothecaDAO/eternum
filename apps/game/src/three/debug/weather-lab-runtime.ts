import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { Scene, Vector3 } from "three";
import { RainEffect } from "../effects/rain-effect";
import { WorldAtmosphereController } from "../effects/world-atmosphere-controller";
import { ThunderBoltManager } from "../managers/thunderbolt-manager";
import { WeatherManager, WeatherType } from "../managers/weather-manager";

/** The lab drives the game's effects, including evolving weather fronts. */
export class WeatherLabRuntime {
  private readonly rain: RainEffect;
  private readonly weather: WeatherManager;
  private strikeStart?: number;
  private readonly bolts: ThunderBoltManager;

  constructor(
    scene: Scene,
    private controls: { target: Vector3 },
    sampleHeight?: (x: number, z: number) => number,
  ) {
    this.rain = new RainEffect(scene, sampleHeight);
    this.weather = new WeatherManager();
    this.bolts = new ThunderBoltManager(scene, sampleHeight);
  }

  setWeather(type: WeatherType): void {
    this.weather.setWeather(type);
  }
  strike(): void {
    if (!wantsLessMotion()) this.strikeStart = performance.now();
  }

  update(delta: number, atmosphere: WorldAtmosphereController): void {
    this.weather.update(delta);
    const state = this.weather.getState();
    atmosphere.applyWeatherModulation(state.skyDarkness, state.fogDensity, state.sunOcclusion, state.ambientBoost);
    const target = this.controls.target;
    this.rain.update(delta, target, state);
    if (this.strikeStart !== undefined) {
      const ageMs = performance.now() - this.strikeStart;
      this.bolts.update({ x: target.x, z: target.z, index: 0, ageMs });
      if (ageMs >= 1000) this.strikeStart = undefined;
    }
  }

  dispose(): void {
    this.bolts.destroy();
    this.rain.dispose();
  }
}
