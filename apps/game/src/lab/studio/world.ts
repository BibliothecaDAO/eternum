import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { Vector3 } from "three";

import { mountLabWorld, type LabLight } from "@/three/debug/lab-world";
import { WeatherType } from "@/three/managers/weather-manager";

import type { StudioWorld } from "./bridge";
import type { StudioPose } from "./camera-path";
import type { StudioStage } from "./stage";
import { STUDIO_LIGHTS } from "./takes";

const OPENING_DISTANCE = 26;

export interface MountedStudio {
  world: StudioWorld;
  dispose(): void;
}

export async function mountStudio(
  container: HTMLElement,
  stage: StudioStage,
  { held }: { held: boolean },
): Promise<MountedStudio> {
  const lab = await mountLabWorld(container, "studio");
  const light: LabLight = {
    cycleProgress: STUDIO_LIGHTS.noon,
    place: null,
    weather: WeatherType.SUNNY,
    grid: false,
    sunFrom: null,
  };
  try {
    lab.ground.showSky();
    await lab.ground.loadProps();
    await stage.prepare({
      scene: lab.scene,
      terrain: lab.ground.terrain,
      camera: lab.camera,
      controls: lab.controls,
      compile: lab.compile,
    });
  } catch (error) {
    stage.dispose();
    lab.dispose();
    throw error;
  }
  stage.setPose(openingPose(stage));
  lab.run(
    (delta) => {
      stage.update(delta);
      const lens = stage.lens();
      lab.ground.focusOn(lens.focus);
      lab.setLens(lens);
    },
    () => light,
  );
  lab.hold(held);
  return {
    world: {
      strike: () => {
        if (!wantsLessMotion()) lab.ground.weather.strike();
      },
      setClock: (clock) => lab.setClock(clock),
      setLight: (cycleProgress) => (light.cycleProgress = cycleProgress),
      setWeather: (weather) => (light.weather = weather),
      setSun: (from) => (light.sunFrom = from ? new Vector3(...from) : null),
      hold: (next) => lab.hold(held || next),
      frame: (seconds) => lab.step(seconds, () => canvasFrame(lab.canvas)),
    },
    dispose: () => {
      stage.dispose();
      lab.dispose();
    },
  };
}

function openingPose(stage: StudioStage): StudioPose {
  const { realm, hyperstructure } = stage.places();
  return {
    target: [(realm[0] + hyperstructure[0]) / 2, realm[1], (realm[2] + hyperstructure[2]) / 2],
    distance: OPENING_DISTANCE,
    tilt: 55,
    turn: 0,
    fov: 34,
  };
}

function canvasFrame(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The studio's canvas gave no frame"))),
      "image/png",
    ),
  );
}
