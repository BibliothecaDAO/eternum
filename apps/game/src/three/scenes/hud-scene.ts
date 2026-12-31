import { frontierAmbience } from "@/audio/ambience/frontier-ambience";
import { getGameModeId } from "@/config/game-modes";
import type { WeatherPlace } from "../managers/weather-front";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { AmbienceManager } from "@/three/managers/ambience-manager";
import { WeatherManager, type WeatherState } from "@/three/managers/weather-manager";
import { SceneManager } from "@/three/scene-manager";
import { GRAPHICS_DEV_GUI_ENABLED, createGuiFolder } from "@/three/utils/gui-manager";
import { clampCycleProgress } from "@/utils/cycle-progress";
import { AmbientLight, HemisphereLight, OrthographicCamera, Scene } from "three";

type GUIController = {
  updateDisplay?: () => void;
};

const DEBUG_TIME_DISPLAY_SYNC_EPSILON = 0.05;

export default class HUDScene {
  private scene: Scene;
  private camera: OrthographicCamera;
  private sceneManager: SceneManager;
  private GUIFolder: any | null = null;
  private ambientLight!: AmbientLight;
  private hemisphereLight!: HemisphereLight;
  private heardStrike?: number;
  private weatherManager!: WeatherManager;
  private ambienceManager!: AmbienceManager;
  private cycleProgress: number = 0;
  private readonly debugTimeControls = {
    overrideTime: false,
    dayProgress: 0,
  };
  private debugTimeOverrideController: GUIController | null = null;
  private debugTimeProgressController: GUIController | null = null;

  constructor(sceneManager: SceneManager) {
    this.scene = new Scene();
    this.sceneManager = sceneManager;
    this.camera = this.createOrthographicCamera();

    this.setupGraphicsDevControls();

    this.addAmbientLight();
    this.addHemisphereLight();

    // Initialize weather and ambience systems
    this.weatherManager = new WeatherManager();

    this.ambienceManager = new AmbienceManager();
    this.setupGraphicsDevEffectControls();
  }

  private setupGraphicsDevControls(): void {
    if (!GRAPHICS_DEV_GUI_ENABLED) {
      return;
    }

    try {
      this.GUIFolder = createGuiFolder("HUD");
      this.GUIFolder.close();
    } catch {
      this.GUIFolder = null;
    }
  }

  private setupGraphicsDevEffectControls(): void {
    if (!this.GUIFolder) {
      return;
    }

    try {
      this.weatherManager.addGUIControls(this.GUIFolder);
      this.ambienceManager.addGUIControls(this.GUIFolder);
      this.addDebugTimeControls();
    } catch {
      // Dev GUI failures must not block HUD startup.
    }
  }

  private createOrthographicCamera(): OrthographicCamera {
    const aspect = window.innerWidth / window.innerHeight;
    const frustumSize = 10;
    const camera = new OrthographicCamera(
      (frustumSize * aspect) / -2,
      (frustumSize * aspect) / 2,
      frustumSize / 2,
      frustumSize / -2,
      0.1,
      1000,
    );

    const cameraDistance = Math.sqrt(2 * 7 * 7);
    const cameraAngle = 60 * (Math.PI / 180);
    const cameraHeight = Math.sin(cameraAngle) * cameraDistance;
    const cameraDepth = Math.cos(cameraAngle) * cameraDistance;

    camera.position.set(0, cameraHeight, cameraDepth);
    camera.lookAt(0, 0, 0);
    camera.up.set(0, 1, 0);

    return camera;
  }

  private addAmbientLight() {
    this.ambientLight = new AmbientLight(0xf3c99f, 3.5);
    this.scene.add(this.ambientLight);

    this.GUIFolder?.add(this.ambientLight, "intensity", 0, 10).name("Ambient Light Intensity");
  }

  private addHemisphereLight() {
    this.hemisphereLight = new HemisphereLight(0xf3c99f, 0xffffff, 0.5);
    this.hemisphereLight.position.set(0, 20, 0);
    this.scene.add(this.hemisphereLight);

    this.GUIFolder?.add(this.hemisphereLight, "intensity", 0, 5).name("Hemisphere Light Intensity");
    this.GUIFolder?.add(this.hemisphereLight.position, "x", -10, 10).name("Hemisphere Light X");
    this.GUIFolder?.add(this.hemisphereLight.position, "y", -10, 10).name("Hemisphere Light Y");
    this.GUIFolder?.add(this.hemisphereLight.position, "z", -10, 10).name("Hemisphere Light Z");
  }

  private addDebugTimeControls() {
    if (!this.GUIFolder) {
      return;
    }

    const timeFolder = this.GUIFolder.addFolder("Time Scrubber");

    this.debugTimeOverrideController = timeFolder
      .add(this.debugTimeControls, "overrideTime")
      .name("Override Time")
      .onChange((enabled: boolean) => this.setDebugTimeOverride(enabled));

    this.debugTimeProgressController = timeFolder
      .add(this.debugTimeControls, "dayProgress", 0, 100, 0.1)
      .name("Day Progress")
      .onChange((value: number) => this.previewDebugTime(value));

    timeFolder.close();
  }

  private setDebugTimeOverride(enabled: boolean) {
    this.debugTimeControls.overrideTime = enabled;

    if (enabled) {
      this.applyDebugCycleProgress(this.debugTimeControls.dayProgress);
      return;
    }

    useUIStore.getState().setDebugCycleProgressOverride(null);
  }

  private previewDebugTime(value: number) {
    const progress = clampCycleProgress(value);
    this.debugTimeControls.dayProgress = progress;
    this.debugTimeControls.overrideTime = true;
    this.debugTimeOverrideController?.updateDisplay?.();
    this.applyDebugCycleProgress(progress);
  }

  private applyDebugCycleProgress(progress: number) {
    this.cycleProgress = progress;
    useUIStore.getState().setDebugCycleProgressOverride(progress);
  }

  private syncDebugTimeControls(cycleProgress: number) {
    if (this.debugTimeControls.overrideTime) {
      return;
    }

    const progress = clampCycleProgress(cycleProgress);
    if (Math.abs(this.debugTimeControls.dayProgress - progress) < DEBUG_TIME_DISPLAY_SYNC_EPSILON) {
      return;
    }

    this.debugTimeControls.dayProgress = progress;
    this.debugTimeProgressController?.updateDisplay?.();
  }

  getScene(): Scene {
    return this.scene;
  }

  getCamera(): OrthographicCamera {
    return this.camera;
  }

  getWeatherState(): WeatherState {
    return this.weatherManager.getState();
  }

  settle(deltaTime: number) {
    if (getGameModeId() === "frontier") frontierAmbience.update(deltaTime, this.weatherManager.getState());
  }

  update(deltaTime: number, cycleProgress?: number, place?: WeatherPlace, reducedMotion = false) {
    // Update weather system (handles rain, wind, transitions)
    this.weatherManager.update(Date.now() / 1000, place, reducedMotion);

    // Track cycle progress for ambience
    if (cycleProgress !== undefined) {
      this.cycleProgress = cycleProgress;
      this.syncDebugTimeControls(cycleProgress);
    }

    // Get current weather state
    const weatherState = this.weatherManager.getState();
    if (getGameModeId() === "frontier") {
      frontierAmbience.update(deltaTime, weatherState);
      const strike = weatherState.strike;
      if (strike && strike.index !== this.heardStrike) {
        this.heardStrike = strike.index;
        frontierAmbience.thunder();
      }
      return;
    }
    const currentWeatherType = weatherState.type;

    // Drive time-of-day and weather layer scheduling in a single pass.
    this.ambienceManager.update(
      this.cycleProgress,
      currentWeatherType,
      deltaTime,
      weatherState.rainIntensity,
      weatherState.stormIntensity,
    );
  }

  onWindowResize(width: number, height: number) {
    const aspect = width / height;
    const frustumSize = 10;
    this.camera.left = (frustumSize * aspect) / -2;
    this.camera.right = (frustumSize * aspect) / 2;
    this.camera.top = frustumSize / 2;
    this.camera.bottom = frustumSize / -2;
    this.camera.updateProjectionMatrix();
  }

  public destroy(): void {
    this.weatherManager.update(0);
    frontierAmbience.stop();
    useUIStore.getState().setDebugCycleProgressOverride(null);

    // Clean up ambience manager
    if (this.ambienceManager) {
      this.ambienceManager.dispose();
    }

    // Clean up lights
    if (this.ambientLight) {
      this.scene.remove(this.ambientLight);
    }
    if (this.hemisphereLight) {
      this.scene.remove(this.hemisphereLight);
    }

    // Clean up GUI folder (if it has a destroy method)
    if (this.GUIFolder && "destroy" in this.GUIFolder && typeof this.GUIFolder.destroy === "function") {
      this.GUIFolder.destroy();
    }

    // Clear scene
    this.scene.clear();
  }
}
