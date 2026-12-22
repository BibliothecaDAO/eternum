import { frontierAmbience } from "@/ui/features/frontier/ambience/frontier-ambience";
import { AmbientLight, DirectionalLight, Scene } from "three";
import type { ThunderBoltManager } from "@/three/managers/thunderbolt-manager";

export interface LightningEffectDeps {
  scene: Scene;
  mainDirectionalLight: DirectionalLight;
  thunderBoltManager: ThunderBoltManager;
}

export class LightningEffectSystem {
  private ambientPurpleLight!: AmbientLight;

  // Lightning state
  private lightningEndTime = 0;
  private originalLightningIntensity = 0;
  private originalLightningColor = 0;
  private nextStormStrikeAt = 0;
  private lightningSequenceTimeout: NodeJS.Timeout | null = null;
  private currentStrikeIndex = 0;
  private readonly lightningStrikes: Array<{ delay: number; duration: number }> = [
    { delay: 0, duration: 80 },
    { delay: 200, duration: 60 },
    { delay: 450, duration: 100 },
    { delay: 700, duration: 40 },
  ];

  constructor(private readonly deps: LightningEffectDeps) {}

  setup(): void {
    this.ambientPurpleLight = new AmbientLight(0x3a1a3a, 0.1);
    this.deps.scene.add(this.ambientPurpleLight);
  }

  getAmbientPurpleLight(): AmbientLight {
    return this.ambientPurpleLight;
  }

  update(stormIntensity: number): void {
    const currentTime = performance.now();
    if (this.lightningEndTime > 0 && currentTime >= this.lightningEndTime) {
      this.endLightning();
    }
    this.updateStormStrikes(stormIntensity, currentTime);
  }

  private startLightningSequence(): void {
    if (this.lightningSequenceTimeout) {
      clearTimeout(this.lightningSequenceTimeout);
    }

    this.currentStrikeIndex = 0;
    this.executeNextStrike();
  }

  private executeNextStrike(): void {
    if (this.currentStrikeIndex >= this.lightningStrikes.length) {
      this.currentStrikeIndex = 0;
      return;
    }

    const strike = this.lightningStrikes[this.currentStrikeIndex];

    this.lightningSequenceTimeout = setTimeout(() => {
      this.triggerSingleLightningStrike(strike.duration);
      this.currentStrikeIndex++;
      this.executeNextStrike();
    }, strike.delay);
  }

  private triggerSingleLightningStrike(duration: number): void {
    const { mainDirectionalLight } = this.deps;

    // Store original values only once
    if (this.lightningEndTime === 0) {
      this.originalLightningIntensity = mainDirectionalLight.intensity;
      this.originalLightningColor = mainDirectionalLight.color.getHex();
    }

    // Apply lightning effect
    mainDirectionalLight.intensity = 3.5;
    mainDirectionalLight.color.setHex(0xe6ccff);

    // Spawn thunder bolts
    this.deps.thunderBoltManager.spawnThunderBolts();

    // Set end time
    this.lightningEndTime = performance.now() + duration;
  }

  private endLightning(): void {
    const { mainDirectionalLight } = this.deps;

    mainDirectionalLight.intensity = this.originalLightningIntensity;
    mainDirectionalLight.color.setHex(this.originalLightningColor);

    this.lightningEndTime = 0;
  }

  private updateStormStrikes(intensity: number, now: number): void {
    if (intensity <= 0.1) {
      if (this.nextStormStrikeAt > 0) this.cleanup();
      return;
    }
    if (now < this.nextStormStrikeAt) return;
    this.nextStormStrikeAt = now + 8000;
    this.startLightningSequence();
    frontierAmbience.thunder();
  }

  cleanup(): void {
    this.nextStormStrikeAt = 0;
    if (this.lightningSequenceTimeout) {
      clearTimeout(this.lightningSequenceTimeout);
      this.lightningSequenceTimeout = null;
    }
    if (this.lightningEndTime > 0) {
      this.endLightning();
    }
    this.deps.thunderBoltManager.cleanup();
  }

  dispose(): void {
    this.cleanup();
    if (this.ambientPurpleLight) {
      this.deps.scene.remove(this.ambientPurpleLight);
    }
  }
}
