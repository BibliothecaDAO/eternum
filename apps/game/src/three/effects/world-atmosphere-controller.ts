import { WORLD_ATMOSPHERE_PRESETS, type TimeOfDayColors } from "./world-atmosphere-presets";
import type { LayerPlace } from "@bibliothecadao/types";
import { DAY_PHASE_PROGRESS, resolveDayPhase } from "@/utils/cycle-progress";
import { placeKeyLight } from "./key-light";
import { setMistBane } from "../terrain/terrain-mist-node";
import type GUI from "lil-gui";
import {
  Scene,
  DirectionalLight,
  HemisphereLight,
  AmbientLight,
  Color,
  Fog,
  Vector3,
  MathUtils,
  Object3D,
} from "three";

interface WorldAtmosphereParams {
  enabled: boolean;
  moonEnabled: boolean;
  cycleSpeed: number; // Multiplier for testing (1.0 = normal)
  transitionSmoothness: number; // 0-1, higher = smoother
  colorTransitionSpeed: number; // How fast colors transition (0.01-1.0)
  sunPositionEasing: number; // How fast sun follows camera (0.01-1.0)
  progressSmoothing: number; // How quickly progress eases toward target (0-1)
}

interface WorldAtmosphereUpdateOptions {
  snap?: boolean;
  environment?: AtmosphereEnvironment;
  baned?: boolean;
}

const LAYER_LIGHTS = {
  veil: WORLD_ATMOSPHERE_PRESETS.veilLayer,
  hollow: WORLD_ATMOSPHERE_PRESETS.hollowLayer,
  deep: WORLD_ATMOSPHERE_PRESETS.deepArena,
} as const satisfies Record<LayerPlace, TimeOfDayColors>;
const LAYER_DAY_SHARE = 0.35;

export type AtmosphereEnvironment = "world" | "ethereal" | LayerPlace;

interface AtmosphereProgressFrame {
  progress: number;
  snapVisualState: boolean;
}

const VISIBILITY_FLOORS = {
  ambientIntensity: 0.48,
  hemisphereIntensity: 0.95,
  sunIntensity: 1.55,
} as const;

const WEATHER_LIMITS = {
  maxWeatherDimming: 0.24,
  maxFogTintBlend: 0.38,
  maxHaze: 0.45,
  maxKeyLightDimming: 0.2,
} as const;

const WORLD_ORIGIN = new Vector3();

const BANE_LIGHT = {
  filter: 0xff7366,
  easeInMs: 4_000,
  easeOutMs: 2_500,
  liftMs: 1_500,
  liftSunColor: 0xfff6e0,
  liftSun: 2,
  liftAmbient: 0.4,
} as const;

export class WorldAtmosphereController {
  private scene: Scene;
  private directionalLight: DirectionalLight;
  private moonLight: DirectionalLight;
  private moonTarget: Object3D;
  private hemisphereLight: HemisphereLight;
  private ambientLight: AmbientLight;
  private fog: Fog;
  public params: WorldAtmosphereParams = {
    enabled: true,
    moonEnabled: true,
    cycleSpeed: 1.0,
    transitionSmoothness: 0.45,
    colorTransitionSpeed: 0.02, // Smooth color transitions
    sunPositionEasing: 0.1, // Smooth sun movement when camera pans
    progressSmoothing: 0.02, // Slow progress easing for gradual day changes
  };

  // Current color state (for smooth transitions)
  private currentColors: TimeOfDayColors = { ...WORLD_ATMOSPHERE_PRESETS.deepNight };

  // Current sun position state (for smooth camera tracking)
  private currentSunPosition: Vector3 = new Vector3();
  private currentSunTarget: Vector3 = new Vector3();
  private readonly targetSunPosition: Vector3 = new Vector3();
  private readonly targetSunTarget: Vector3 = new Vector3();
  private readonly tempColor1: Color = new Color();
  private readonly tempColor2: Color = new Color();
  private readonly tempColor3: Color = new Color();
  private readonly tempHSL: { h: number; s: number; l: number } = { h: 0, s: 0, l: 0 };
  private readonly stormTint: Color = new Color(0x606880);
  private readonly lastUpdateSkyColor: Color = new Color();
  private readonly lastUpdateFogColor: Color = new Color();
  private lastUpdateDirIntensity: number = 0;
  private lastUpdateHemiIntensity: number = 0;
  private lastUpdateAmbientIntensity: number = 0;
  private lastUpdateMoonIntensity: number = 0;
  private currentAngle: number = 0; // Track smoothed angular progress
  private isProgressInitialized: boolean = false;
  private readonly fullRotation: number = Math.PI * 2;
  private isDisposed = false;
  private environment: AtmosphereEnvironment = "world";
  private baned = false;
  private baneWeight = 0;
  private baneCheckedAt: number | null = null;
  private liftStartedAt: number | null = null;

  // Store original lighting values to restore when disabled
  private originalLightingState: {
    directionalColor: Color;
    directionalIntensity: number;
    directionalPosition: Vector3;
    hemisphereColor: Color;
    hemisphereGroundColor: Color;
    hemisphereIntensity: number;
    ambientColor: Color;
    ambientIntensity: number;
    sceneBackground: Color;
    fogColor: Color;
  };

  constructor(
    scene: Scene,
    directionalLight: DirectionalLight,
    hemisphereLight: HemisphereLight,
    ambientLight: AmbientLight,
    fog: Fog,
    private readonly noon: "day" | "realmDay" = "day",
  ) {
    this.scene = scene;
    this.directionalLight = directionalLight;
    this.hemisphereLight = hemisphereLight;
    this.ambientLight = ambientLight;
    this.fog = fog;

    this.moonLight = new DirectionalLight(0x9cb6ff, 0);
    this.moonLight.castShadow = false;
    this.moonTarget = new Object3D();
    this.scene.add(this.moonTarget);
    this.moonLight.target = this.moonTarget;
    this.moonLight.position.copy(this.directionalLight.position);
    this.scene.add(this.moonLight);

    // Store original lighting state
    this.originalLightingState = {
      directionalColor: this.directionalLight.color.clone(),
      directionalIntensity: this.directionalLight.intensity,
      directionalPosition: this.directionalLight.position.clone(),
      hemisphereColor: this.hemisphereLight.color.clone(),
      hemisphereGroundColor: this.hemisphereLight.groundColor.clone(),
      hemisphereIntensity: this.hemisphereLight.intensity,
      ambientColor: this.ambientLight.color.clone(),
      ambientIntensity: this.ambientLight.intensity,
      sceneBackground: (this.scene.background as Color).clone(),
      fogColor: this.fog.color.clone(),
    };
  }

  /**
   * Update the world atmosphere based on game cycle progress (0-100)
   * @param cycleProgress - Game cycle progress (0-100)
   * @param cameraTarget - Optional camera target position to offset sun position
   */
  update(cycleProgress: number, cameraTarget?: Vector3, options: WorldAtmosphereUpdateOptions = {}): void {
    if (!this.params.enabled) return;
    const environment = options.environment ?? "world";
    const environmentChanged = environment !== this.environment;
    this.environment = environment;

    // Apply cycle speed multiplier for testing
    const adjustedProgress = this.environment === "ethereal" ? 0 : (cycleProgress * this.params.cycleSpeed) % 100;
    const progressFrame = this.resolveAtmosphereProgress(adjustedProgress, options.snap === true || environmentChanged);

    // Get target colors for current time, then grade nighttime toward cooler tones
    const layerLight = this.layerLight();
    const dayColors = this.applyNightTemperatureGrading(
      this.getInterpolatedTimeColors(progressFrame.progress),
      progressFrame.progress,
    );
    const targetColors = layerLight ? this.lerpTimeColors(layerLight, dayColors, LAYER_DAY_SHARE) : dayColors;

    const now = performance.now();
    this.followBane(options.baned === true, now);
    const shownColors = this.withBane(targetColors);

    // Smoothly transition current colors toward target colors
    this.currentColors = progressFrame.snapVisualState
      ? shownColors
      : this.lerpTimeColors(this.currentColors, shownColors, this.params.colorTransitionSpeed);

    // Update lighting with smoothed colors
    this.updateLighting(this.withLiftFlash(this.currentColors, now));
    setMistBane(this.baneWeight);

    // Store baseline values so applyWeatherModulation can darken non-destructively
    this.lastUpdateSkyColor.copy(this.scene.background as Color);
    this.lastUpdateFogColor.copy(this.fog.color);
    this.lastUpdateDirIntensity = this.directionalLight.intensity;
    this.lastUpdateHemiIntensity = this.hemisphereLight.intensity;
    this.lastUpdateAmbientIntensity = this.ambientLight.intensity;

    // Update sun position (relative to camera target if provided)
    this.updateSunPosition(cameraTarget, progressFrame.snapVisualState);
    this.updateMoonLighting(progressFrame.progress, layerLight ? LAYER_DAY_SHARE : 1);
  }

  private followBane(baned: boolean, now: number): void {
    const checkedAt = this.baneCheckedAt;
    this.baneCheckedAt = now;
    if (this.baned && !baned) this.liftStartedAt = now;
    this.baned = baned;
    if (checkedAt === null) {
      this.baneWeight = baned ? 1 : 0;
      return;
    }
    const elapsed = now - checkedAt;
    this.baneWeight = baned
      ? Math.min(1, this.baneWeight + elapsed / BANE_LIGHT.easeInMs)
      : Math.max(0, this.baneWeight - elapsed / BANE_LIGHT.easeOutMs);
  }

  private withBane(colors: TimeOfDayColors): TimeOfDayColors {
    if (this.baneWeight === 0) return colors;
    return {
      ...colors,
      skyColor: this.banedColor(colors.skyColor),
      groundColor: this.banedColor(colors.groundColor),
      sunColor: this.banedColor(colors.sunColor),
      ambientColor: this.banedColor(colors.ambientColor),
      fogColor: this.banedColor(colors.fogColor),
    };
  }

  private banedColor(hex: number): number {
    this.tempColor1.setHex(hex);
    this.tempColor2.copy(this.tempColor1).multiply(this.tempColor3.setHex(BANE_LIGHT.filter));
    return this.tempColor1.lerp(this.tempColor2, this.baneWeight).getHex();
  }

  private withLiftFlash(colors: TimeOfDayColors, now: number): TimeOfDayColors {
    if (this.liftStartedAt === null) return colors;
    const left = 1 - (now - this.liftStartedAt) / BANE_LIGHT.liftMs;
    if (left <= 0) {
      this.liftStartedAt = null;
      return colors;
    }
    const flash = left * left;
    return {
      ...colors,
      sunColor: this.lerpColor(colors.sunColor, BANE_LIGHT.liftSunColor, flash),
      sunIntensity: colors.sunIntensity + BANE_LIGHT.liftSun * flash,
      ambientIntensity: colors.ambientIntensity + BANE_LIGHT.liftAmbient * flash,
    };
  }

  private layerLight(): TimeOfDayColors | null {
    return this.environment in LAYER_LIGHTS ? LAYER_LIGHTS[this.environment as LayerPlace] : null;
  }

  get shownProgress(): number {
    return (MathUtils.euclideanModulo(this.currentAngle, this.fullRotation) / this.fullRotation) * 100;
  }

  private resolveAtmosphereProgress(adjustedProgress: number, forceSnap: boolean): AtmosphereProgressFrame {
    const targetAngle = (adjustedProgress / 100) * this.fullRotation;
    const shouldSnap = forceSnap || !this.isProgressInitialized;

    if (shouldSnap) {
      this.currentAngle = targetAngle;
      this.isProgressInitialized = true;
    } else {
      this.currentAngle = this.lerpAngle(this.currentAngle, targetAngle, this.params.progressSmoothing);
    }

    return { progress: this.shownProgress, snapVisualState: shouldSnap };
  }

  /**
   * Get interpolated colors based on cycle progress with smooth transitions
   */
  private getInterpolatedTimeColors(progress: number): TimeOfDayColors {
    // Define key points in the cycle
    const keyPoints = [
      { progress: 0, preset: "deepNight" },
      { progress: DAY_PHASE_PROGRESS.dawn, preset: "dawn" },
      { progress: DAY_PHASE_PROGRESS.morning, preset: "morning" },
      { progress: DAY_PHASE_PROGRESS.afternoon, preset: this.noon },
      { progress: DAY_PHASE_PROGRESS.lateAfternoon, preset: "afternoon" },
      { progress: DAY_PHASE_PROGRESS.dusk, preset: "dusk" },
      { progress: DAY_PHASE_PROGRESS.evening, preset: "evening" },
      { progress: DAY_PHASE_PROGRESS.night, preset: "deepNight" },
    ];

    // Find the two key points to interpolate between
    let startPoint = keyPoints[0];
    let endPoint = keyPoints[1];

    for (let i = 0; i < keyPoints.length - 1; i++) {
      if (progress >= keyPoints[i].progress && progress <= keyPoints[i + 1].progress) {
        startPoint = keyPoints[i];
        endPoint = keyPoints[i + 1];
        break;
      }
    }

    // Calculate interpolation factor
    const range = endPoint.progress - startPoint.progress;
    const localProgress = progress - startPoint.progress;
    let t = range > 0 ? localProgress / range : 0;

    // Apply smoothing (ease-in-out)
    t = this.smoothStep(t, this.params.transitionSmoothness);

    // Get the two presets to interpolate
    const startColors = WORLD_ATMOSPHERE_PRESETS[startPoint.preset];
    const endColors = WORLD_ATMOSPHERE_PRESETS[endPoint.preset];

    // Interpolate all values
    return {
      skyColor: this.lerpColor(startColors.skyColor, endColors.skyColor, t),
      groundColor: this.lerpColor(startColors.groundColor, endColors.groundColor, t),
      sunColor: this.lerpColor(startColors.sunColor, endColors.sunColor, t),
      ambientColor: this.lerpColor(startColors.ambientColor, endColors.ambientColor, t),
      fogColor: this.lerpColor(startColors.fogColor, endColors.fogColor, t),
      hemisphereIntensity: MathUtils.lerp(startColors.hemisphereIntensity, endColors.hemisphereIntensity, t),
      sunIntensity: MathUtils.lerp(startColors.sunIntensity, endColors.sunIntensity, t),
      ambientIntensity: MathUtils.lerp(startColors.ambientIntensity, endColors.ambientIntensity, t),
      fogNear: MathUtils.lerp(startColors.fogNear, endColors.fogNear, t),
      fogFar: MathUtils.lerp(startColors.fogFar, endColors.fogFar, t),
    };
  }

  /**
   * Smooth step interpolation for natural transitions
   */
  private smoothStep(t: number, smoothness: number): number {
    // Apply smoothstep function based on smoothness parameter
    if (smoothness < 0.01) return t; // Linear

    // Smoothstep: 3t² - 2t³
    const smoothT = t * t * (3 - 2 * t);

    // Blend between linear and smooth based on smoothness parameter
    return MathUtils.lerp(t, smoothT, smoothness);
  }

  /**
   * Interpolate between two hex colors
   */
  private lerpColor(color1: number, color2: number, t: number): number {
    this.tempColor1.setHex(color1);
    this.tempColor2.setHex(color2);
    this.tempColor1.lerp(this.tempColor2, t);
    return this.tempColor1.getHex();
  }

  /**
   * Keep night readable by pushing the palette cooler rather than darker.
   */
  private applyNightTemperatureGrading(colors: TimeOfDayColors, progress: number): TimeOfDayColors {
    const nightToneFactor = this.resolveNightToneFactor(progress);
    if (nightToneFactor <= 0) {
      return colors;
    }

    const tintStrength = 0.16 + nightToneFactor * 0.24;
    const saturationScale = 1 - nightToneFactor * 0.18;

    return {
      ...colors,
      skyColor: colors.skyColor,
      groundColor: this.applyCoolTint(colors.groundColor, 0x4f638f, tintStrength * 0.75, saturationScale * 0.95),
      sunColor: this.applyCoolTint(colors.sunColor, 0xc9d8ff, tintStrength * 0.85, saturationScale),
      ambientColor: this.applyCoolTint(colors.ambientColor, 0x8099d9, tintStrength, saturationScale),
      fogColor: colors.fogColor,
    };
  }

  private resolveNightToneFactor(progress: number): number {
    if (progress <= 25) {
      return MathUtils.clamp((25 - progress) / 25, 0, 1);
    }

    if (progress >= 75) {
      return MathUtils.clamp((progress - 75) / 25, 0, 1);
    }

    return 0;
  }

  private applyCoolTint(
    baseColorHex: number,
    tintColorHex: number,
    tintStrength: number,
    saturationScale: number,
  ): number {
    this.tempColor1.setHex(baseColorHex);
    this.tempColor2.setHex(tintColorHex);
    this.tempColor1.lerp(this.tempColor2, MathUtils.clamp(tintStrength, 0, 1));

    this.tempColor1.getHSL(this.tempHSL);
    this.tempColor1.setHSL(this.tempHSL.h, MathUtils.clamp(this.tempHSL.s * saturationScale, 0, 1), this.tempHSL.l);

    return this.tempColor1.getHex();
  }

  /**
   * Lerp between two complete time color sets for smooth temporal transitions
   */
  private lerpTimeColors(current: TimeOfDayColors, target: TimeOfDayColors, t: number): TimeOfDayColors {
    return {
      skyColor: this.lerpColor(current.skyColor, target.skyColor, t),
      groundColor: this.lerpColor(current.groundColor, target.groundColor, t),
      sunColor: this.lerpColor(current.sunColor, target.sunColor, t),
      ambientColor: this.lerpColor(current.ambientColor, target.ambientColor, t),
      fogColor: this.lerpColor(current.fogColor, target.fogColor, t),
      hemisphereIntensity: MathUtils.lerp(current.hemisphereIntensity, target.hemisphereIntensity, t),
      sunIntensity: MathUtils.lerp(current.sunIntensity, target.sunIntensity, t),
      ambientIntensity: MathUtils.lerp(current.ambientIntensity, target.ambientIntensity, t),
      fogNear: MathUtils.lerp(current.fogNear, target.fogNear, t),
      fogFar: MathUtils.lerp(current.fogFar, target.fogFar, t),
    };
  }

  /**
   * Update all lighting based on interpolated time colors
   */
  private updateLighting(timeColors: TimeOfDayColors): void {
    const readableTimeColors = this.applyVisibilityFloors(timeColors);

    // Update scene background (sky)
    (this.scene.background as Color).setHex(
      this.layerLight() ? readableTimeColors.fogColor : readableTimeColors.skyColor,
    );

    // Update directional light (sun/moon)
    this.directionalLight.color.setHex(readableTimeColors.sunColor);
    this.directionalLight.intensity = readableTimeColors.sunIntensity;

    // Update hemisphere light
    this.hemisphereLight.color.setHex(readableTimeColors.skyColor);
    this.hemisphereLight.groundColor.setHex(readableTimeColors.groundColor);
    this.hemisphereLight.intensity = readableTimeColors.hemisphereIntensity;

    // Update ambient light
    this.ambientLight.color.setHex(readableTimeColors.ambientColor);
    this.ambientLight.intensity = readableTimeColors.ambientIntensity;

    // Update fog
    this.fog.color.setHex(readableTimeColors.fogColor);
  }

  private applyVisibilityFloors(timeColors: TimeOfDayColors): TimeOfDayColors {
    return {
      ...timeColors,
      ambientIntensity: Math.max(timeColors.ambientIntensity, VISIBILITY_FLOORS.ambientIntensity),
      hemisphereIntensity: Math.max(timeColors.hemisphereIntensity, VISIBILITY_FLOORS.hemisphereIntensity),
      sunIntensity: Math.max(timeColors.sunIntensity, VISIBILITY_FLOORS.sunIntensity),
    };
  }

  /** Places the key light around the camera target when given, else around the world's origin. */
  private updateSunPosition(cameraTarget?: Vector3, snapPosition: boolean = false): void {
    placeKeyLight(cameraTarget ?? WORLD_ORIGIN, this.targetSunPosition, this.targetSunTarget);
    if (snapPosition) {
      this.currentSunPosition.copy(this.targetSunPosition);
      this.currentSunTarget.copy(this.targetSunTarget);
    } else {
      // Smoothly lerp current sun position toward target
      this.currentSunPosition.lerp(this.targetSunPosition, this.params.sunPositionEasing);
      this.currentSunTarget.lerp(this.targetSunTarget, this.params.sunPositionEasing);
    }

    this.directionalLight.position.copy(this.currentSunPosition);
    this.directionalLight.target.position.copy(this.currentSunTarget);
    this.directionalLight.target.updateMatrixWorld();
  }

  /** The moon is the night's key light: it stands where the sun does, in its own cool colour. */
  private updateMoonLighting(progress: number, share: number): void {
    const nightToneFactor = this.params.moonEnabled ? this.resolveNightToneFactor(progress) : 0;
    this.moonLight.intensity = 0.95 * nightToneFactor * share;
    this.lastUpdateMoonIntensity = this.moonLight.intensity;
    this.moonLight.color.setHex(0xb3ccff);
    this.moonLight.position.copy(this.currentSunPosition);
    this.moonTarget.position.copy(this.currentSunTarget);
    this.moonTarget.updateMatrixWorld();
  }

  /**
   * Apply weather modulation to lighting
   * Call this after update() to overlay weather effects on the current atmosphere
   *
   * @param skyDarkness - How much to darken the sky (0-1)
   * @param fogDensity - How much to increase fog density (0-1)
   * @param sunOcclusion - How much clouds block the sun (0-1)
   * @param ambientBoost - How much weather should brighten shadows (0-1)
   */
  applyWeatherModulation(skyDarkness: number, fogDensity: number, sunOcclusion: number = 0, ambientBoost = 0): void {
    if (!this.params.enabled || this.environment !== "world") return;

    const haze = MathUtils.clamp(fogDensity, 0, WEATHER_LIMITS.maxHaze);
    const keyLightDimming = MathUtils.clamp(sunOcclusion, 0, 1) * WEATHER_LIMITS.maxKeyLightDimming;
    const shadowLift = MathUtils.clamp(ambientBoost, 0, 1);

    const weatherDimming = MathUtils.clamp(skyDarkness, 0, 1) * WEATHER_LIMITS.maxWeatherDimming;
    const darkenFactor = 1 - weatherDimming;
    (this.scene.background as Color).copy(this.lastUpdateSkyColor).multiplyScalar(darkenFactor);

    const reductionFactor = 1 - keyLightDimming;
    this.directionalLight.intensity = Math.max(
      VISIBILITY_FLOORS.sunIntensity,
      this.lastUpdateDirIntensity * reductionFactor,
    );
    this.hemisphereLight.intensity = Math.max(
      VISIBILITY_FLOORS.hemisphereIntensity,
      this.lastUpdateHemiIntensity + shadowLift,
    );
    this.ambientLight.intensity = Math.max(
      VISIBILITY_FLOORS.ambientIntensity,
      this.lastUpdateAmbientIntensity + shadowLift,
    );

    this.moonLight.intensity = this.params.moonEnabled ? this.lastUpdateMoonIntensity * reductionFactor : 0;

    const fogTintBlend = Math.min(haze, WEATHER_LIMITS.maxFogTintBlend);
    this.fog.color.copy(this.lastUpdateFogColor).lerp(this.stormTint, fogTintBlend);
  }

  /**
   * Enable or disable the atmosphere controller
   */
  setEnabled(enabled: boolean): void {
    this.params.enabled = enabled;

    if (!enabled) {
      // Restore original lighting
      this.restoreOriginalLighting();
      this.isProgressInitialized = false;
    }
  }

  /**
   * Restore original lighting state
   */
  private restoreOriginalLighting(): void {
    this.environment = "world";
    this.directionalLight.color.copy(this.originalLightingState.directionalColor);
    this.directionalLight.intensity = this.originalLightingState.directionalIntensity;
    this.directionalLight.position.copy(this.originalLightingState.directionalPosition);

    this.hemisphereLight.color.copy(this.originalLightingState.hemisphereColor);
    this.hemisphereLight.groundColor.copy(this.originalLightingState.hemisphereGroundColor);
    this.hemisphereLight.intensity = this.originalLightingState.hemisphereIntensity;

    this.ambientLight.color.copy(this.originalLightingState.ambientColor);
    this.ambientLight.intensity = this.originalLightingState.ambientIntensity;

    (this.scene.background as Color).copy(this.originalLightingState.sceneBackground);

    this.fog.color.copy(this.originalLightingState.fogColor);
    this.moonLight.intensity = 0;
    this.isProgressInitialized = false;
  }

  /**
   * Set cycle speed for testing
   */
  setCycleSpeed(speed: number): void {
    this.params.cycleSpeed = Math.max(0.1, Math.min(10, speed));
  }

  /**
   * Get current time of day as string (for debugging/UI)
   */
  getTimeOfDay(progress: number): string {
    return resolveDayPhase(progress).name;
  }

  /**
   * Add GUI controls for world atmosphere
   */
  addGUIControls(guiFolder: GUI): void {
    const atmosphereFolder = guiFolder.addFolder("World Atmosphere");

    atmosphereFolder
      .add(this.params, "enabled")
      .name("Enable Atmosphere")
      .onChange((value: boolean) => {
        this.setEnabled(value);
      });

    atmosphereFolder.add(this.params, "moonEnabled").name("Moon");
    atmosphereFolder.add(this.params, "cycleSpeed", 0.1, 10, 0.1).name("Cycle Speed");

    atmosphereFolder.add(this.params, "transitionSmoothness", 0, 1, 0.05).name("Transition Smoothness");

    atmosphereFolder.add(this.params, "colorTransitionSpeed", 0.01, 1.0, 0.01).name("Color Transition Speed");

    atmosphereFolder.add(this.params, "sunPositionEasing", 0.01, 1.0, 0.01).name("Sun Position Easing");

    atmosphereFolder.add(this.params, "progressSmoothing", 0.001, 0.5, 0.001).name("Progress Smoothing");

    // Add manual time control for testing
    const timeControl = { manualProgress: 0 };
    atmosphereFolder
      .add(timeControl, "manualProgress", 0, 100, 1)
      .name("Manual Time")
      .onChange((value: number) => {
        if (!this.params.enabled) {
          this.params.enabled = true;
        }
        this.update(value);
      });

    atmosphereFolder.close();
  }

  /**
   * Dispose of resources
   */
  dispose(): void {
    if (this.isDisposed) {
      console.warn("WorldAtmosphereController already disposed, skipping cleanup");
      return;
    }
    this.isDisposed = true;

    this.restoreOriginalLighting();
    this.scene.remove(this.moonLight);
    this.scene.remove(this.moonTarget);
  }

  /**
   * Interpolate between two angles while respecting wrap-around
   */
  private lerpAngle(current: number, target: number, t: number): number {
    return current + this.getShortestAngleDelta(current, target) * MathUtils.clamp(t, 0, 1);
  }

  private getShortestAngleDelta(current: number, target: number): number {
    return MathUtils.euclideanModulo(target - current + Math.PI, this.fullRotation) - Math.PI;
  }
}
