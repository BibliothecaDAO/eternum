import { Group, InstancedMesh, Mesh, type Object3D, Vector3, type Camera, type Scene } from "three";
import { afterWorldInteractive } from "@/game-entry/world-interactive";
import { afterFrameIsDrawn } from "@/utils/frame-or-timeout";
import { blowCue, type Blow } from "@/three/combat/blow";
import type { WorldFxPalette } from "@/three/fx/world-fx-materials";
import { WorldFxParticlePool, type WorldFxParticleSpawn } from "@/three/fx/world-fx-pools";
import { createWorldFxRuntime, type WorldFxRuntime, type WorldFxTone } from "@/three/fx/world-fx-runtime";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import { sceneLightOf, type SceneLight } from "@/three/scene-light";
import {
  EffectLight,
  FireJet,
  GlowOrb,
  GroundGlow,
  LightningArc,
  NovaBeam,
  type EffectLightLook,
  type SpellColours,
} from "./rigged-beast-vfx";

export type SpellSchool = "fey" | "shade";

const SPELL_COLOURS: Record<SpellSchool, SpellColours> = {
  fey: { halo: "#b77dff", body: "#2fd2ff", core: "#fff0ff" },
  shade: { halo: "#6d2bff", body: "#5cffb4", core: "#eafff5" },
};

const FIRE_COLOURS: SpellColours = { halo: "#ff3d08", body: "#ff7a1a", core: "#ffe9a8" };

const BREATH_LIGHT: EffectLightLook = { colour: FIRE_COLOURS.body, intensity: 14, flicker: 0.35, poolStrength: 16 };
const SPELL_LIGHTS: Record<SpellSchool, EffectLightLook> = {
  fey: { colour: SPELL_COLOURS.fey.body, intensity: 12, flicker: 0.15, poolStrength: 6 },
  shade: { colour: SPELL_COLOURS.shade.halo, intensity: 16, flicker: 0.7, poolStrength: 6 },
};
const POOL_REACH = 2.5;

const spellPalette = (school: SpellSchool): WorldFxPalette => ({
  dim: SPELL_COLOURS[school].body,
  bright: SPELL_COLOURS[school].core,
});

const FIRE_CAPACITY = 1_024;
const SPELL_CAPACITY = 512;
const SMOKE_CAPACITY = 128;
const FIRE_JET_LENGTH = 1.25;
const CONCURRENT_CHANNEL_CAPACITY = 4;

const DIRECTION_TMP = new Vector3();
const OFFSET_TMP = new Vector3();

const emissionCount = (perSecond: number, deltaSeconds: number): number =>
  Math.floor(perSecond * deltaSeconds + Math.random());

const between = (low: number, high: number): number => low + Math.random() * (high - low);

function randomDirection(target: Vector3): Vector3 {
  const height = between(-1, 1);
  const angle = between(0, Math.PI * 2);
  const radius = Math.sqrt(1 - height * height);
  return target.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
}

function glow(position: Readonly<Vector3>, velocity: Readonly<Vector3>): WorldFxParticleSpawn {
  return {
    effectId: 0,
    gravity: 0,
    kind: "flame",
    lifetimeSeconds: 0.3,
    positionX: position.x,
    positionY: position.y,
    positionZ: position.z,
    rotation: between(0, Math.PI * 2),
    size: 0.1,
    spin: between(-2, 2),
    tone: Math.random(),
    velocityX: velocity.x,
    velocityY: velocity.y,
    velocityZ: velocity.z,
  };
}

interface BreathChannel {
  readonly jet: FireJet;
  readonly scorch: GroundGlow;
  readonly light: EffectLight;
  owner: number | null;
}

interface SpellChannel {
  readonly handOrb: GlowOrb;
  readonly landingOrb: GlowOrb;
  readonly burn: GroundGlow;
  readonly light: EffectLight;
  readonly beam: NovaBeam | null;
  readonly arc: LightningArc | null;
  owner: number | null;
}

function claimChannel<T extends { owner: number | null }>(channels: readonly T[], casterId: number): T {
  for (const channel of channels) {
    if (channel.owner === casterId) return channel;
  }
  for (const channel of channels) {
    if (channel.owner === null) {
      channel.owner = casterId;
      return channel;
    }
  }
  channels[0].owner = casterId;
  return channels[0];
}

const eachChannel = <T>(make: () => T): T[] => Array.from({ length: CONCURRENT_CHANNEL_CAPACITY }, make);

const breathChannel = (sceneLight: SceneLight | null): BreathChannel => ({
  jet: new FireJet(),
  scorch: new GroundGlow(FIRE_COLOURS),
  light: new EffectLight(BREATH_LIGHT, sceneLight),
  owner: null,
});

const spellChannel = (school: SpellSchool, sceneLight: SceneLight | null): SpellChannel => ({
  handOrb: new GlowOrb(SPELL_COLOURS[school]),
  landingOrb: new GlowOrb(SPELL_COLOURS[school]),
  burn: new GroundGlow(SPELL_COLOURS[school]),
  light: new EffectLight(SPELL_LIGHTS[school], sceneLight),
  beam: school === "fey" ? new NovaBeam(SPELL_COLOURS.fey) : null,
  arc: school === "shade" ? new LightningArc(SPELL_COLOURS.shade) : null,
  owner: null,
});

export class RiggedBeastEffects {
  public readonly root = new Group();
  private readonly fx: WorldFxRuntime;
  private readonly fire = new WorldFxParticlePool("additive", FIRE_CAPACITY);
  private readonly smoke = new WorldFxParticlePool("smoke", SMOKE_CAPACITY);
  private readonly spells: Record<SpellSchool, WorldFxParticlePool> = {
    fey: new WorldFxParticlePool("additive", SPELL_CAPACITY, spellPalette("fey")),
    shade: new WorldFxParticlePool("additive", SPELL_CAPACITY, spellPalette("shade")),
  };
  private readonly breathChannels: readonly BreathChannel[];
  private readonly spellChannels: Readonly<Record<SpellSchool, readonly SpellChannel[]>>;
  private seed = 1;
  private readonly laterEffects: Object3D[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
  ) {
    this.root.name = "rigged-beast-effects";
    this.fx = createWorldFxRuntime({ scene, camera });
    const sceneLight = sceneLightOf(scene);
    this.breathChannels = eachChannel(() => breathChannel(sceneLight));
    this.spellChannels = {
      fey: eachChannel(() => spellChannel("fey", sceneLight)),
      shade: eachChannel(() => spellChannel("shade", sceneLight)),
    };
    this.root.add(this.fire.mesh, this.smoke.mesh, this.spells.fey.mesh, this.spells.shade.mesh);
    this.laterEffects.push(...this.root.children);
    for (const channel of this.breathChannels) {
      this.root.add(channel.jet.group, channel.scorch.mesh, channel.light.pool);
    }
    for (const channel of this.allSpellChannels()) {
      const parts = [channel.handOrb.group, channel.landingOrb.group, channel.burn.mesh, channel.light.pool];
      if (channel.beam) parts.push(channel.beam.group);
      if (channel.arc) parts.push(channel.arc.mesh);
      this.root.add(...parts);
      if (channel === this.spellChannels.fey[0] || channel === this.spellChannels.shade[0])
        this.laterEffects.push(...parts);
    }
    scene.add(this.root);
  }

  public async compile(compilePipelines?: PipelineCompiler): Promise<void> {
    if (!compilePipelines) return;
    const flame = this.breathChannels[0];
    const breath = new Group().add(flame.jet.group.clone(), flame.scorch.mesh.clone(), flame.light.pool.clone());
    await compilePipelines(breath, this.scene);
    const blocking = compilePipelines.blocksFrames?.();
    if (!blocking) await new Promise<void>(afterWorldInteractive);
    const meshes: Mesh[] = [];
    for (const part of this.laterEffects)
      part.traverse((child) => {
        if (child instanceof Mesh) meshes.push(child);
      });
    for (const mesh of meshes) {
      if (!blocking) await afterFrameIsDrawn();
      if (!this.root.parent) return;
      const sample = mesh.clone(false);
      try {
        await compilePipelines(sample, this.scene);
      } finally {
        if (sample instanceof InstancedMesh) sample.dispose();
      }
    }
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) this.clear();
  }

  public blow(blow: Blow): void {
    this.fx.emit(blowCue(blow));
  }

  public impact(position: Readonly<Vector3>, normal: Readonly<Vector3>, scale: number, tone: WorldFxTone): void {
    this.fx.emit({ kind: "impact", position, normal, scale, seed: this.seed++, tone });
  }

  public dust(position: Readonly<Vector3>, scale: number): void {
    this.fx.emit({ kind: "burst", count: 14, position, scale, seed: this.seed++ });
  }

  public breathe(
    casterId: number,
    mouth: Readonly<Vector3>,
    direction: Readonly<Vector3>,
    scale: number,
    groundY: number,
    deltaSeconds: number,
  ): void {
    const channel = claimChannel(this.breathChannels, casterId);
    const length = scale * FIRE_JET_LENGTH;
    channel.jet.burn(mouth, direction, length);
    const toGround = direction.y < -1e-4 ? (mouth.y - groundY) / -direction.y : -1;
    if (toGround > 0 && toGround < length * 1.15) {
      DIRECTION_TMP.copy(mouth).addScaledVector(direction, toGround);
      channel.scorch.burn(DIRECTION_TMP.setY(groundY), scale * 0.6);
    }
    DIRECTION_TMP.copy(mouth).addScaledVector(direction, length * 0.5);
    channel.light.shine(DIRECTION_TMP, groundY, scale * POOL_REACH);
    for (let i = emissionCount(36, deltaSeconds); i > 0; i--) {
      const speed = scale * between(2.6, 4.2);
      const velocity = randomDirection(OFFSET_TMP)
        .multiplyScalar(speed * 0.22)
        .addScaledVector(direction, speed);
      this.fire.spawn({
        ...glow(mouth, velocity),
        gravity: -1.4,
        kind: "spark",
        lifetimeSeconds: between(0.35, 0.7),
        size: scale * 0.04,
        tone: 0.85,
      });
    }
    for (let i = emissionCount(10, deltaSeconds); i > 0; i--) {
      const velocity = OFFSET_TMP.copy(direction)
        .multiplyScalar(scale * 0.7)
        .setY(0.4 * scale);
      DIRECTION_TMP.copy(mouth).addScaledVector(direction, scale * FIRE_JET_LENGTH * between(0.75, 1));
      this.smoke.spawn({
        ...glow(DIRECTION_TMP, velocity),
        gravity: 0.03,
        kind: "smoke",
        lifetimeSeconds: between(0.8, 1.3),
        size: scale * between(0.2, 0.32),
      });
    }
  }

  public charge(
    casterId: number,
    school: SpellSchool,
    hand: Readonly<Vector3>,
    scale: number,
    deltaSeconds: number,
  ): void {
    const channel = claimChannel(this.spellChannels[school], casterId);
    const pool = this.spells[school];
    const radius = scale * 0.3;
    const seconds = 0.28;
    for (let i = emissionCount(55, deltaSeconds); i > 0; i--) {
      const outward = randomDirection(OFFSET_TMP);
      DIRECTION_TMP.copy(hand).addScaledVector(outward, radius);
      pool.spawn({
        ...glow(DIRECTION_TMP, outward.multiplyScalar(-radius / seconds)),
        lifetimeSeconds: seconds,
        size: scale * between(0.035, 0.07),
      });
    }
    channel.handOrb.shine(hand, scale * 0.13);
  }

  public channel(
    casterId: number,
    school: SpellSchool,
    hand: Readonly<Vector3>,
    target: Readonly<Vector3>,
    scale: number,
    deltaSeconds: number,
    landing: boolean,
  ): void {
    const channel = claimChannel(this.spellChannels[school], casterId);
    if (channel.beam) channel.beam.hold(hand, target, scale * 1.7);
    else channel.arc?.strike(hand, target, this.camera, scale * 0.16, deltaSeconds);
    channel.handOrb.shine(hand, scale * 0.17);
    channel.landingOrb.shine(target, scale * 0.3);
    channel.burn.burn(target, scale * 0.85);
    channel.light.shine(DIRECTION_TMP.copy(target).setY(target.y + scale * 0.35), target.y, scale * POOL_REACH);
    const back = DIRECTION_TMP.copy(hand).sub(target).normalize();
    if (landing) this.impact(target, back, scale, "arcane");
    const pool = this.spells[school];
    for (let i = emissionCount(70, deltaSeconds); i > 0; i--) {
      const thrown = randomDirection(OFFSET_TMP)
        .multiplyScalar(scale * between(0.8, 2.2))
        .addScaledVector(back, scale * 0.8);
      pool.spawn({
        ...glow(target, thrown),
        gravity: -1.6,
        kind: "spark",
        lifetimeSeconds: between(0.25, 0.55),
        size: scale * 0.05,
      });
    }
  }

  public shimmer(school: SpellSchool, center: Readonly<Vector3>, scale: number, deltaSeconds: number): void {
    for (let i = emissionCount(12, deltaSeconds); i > 0; i--) {
      DIRECTION_TMP.set(between(-0.4, 0.4), between(-0.5, 0.45), between(-0.3, 0.3)).multiplyScalar(scale).add(center);
      this.spells[school].spawn({
        ...glow(DIRECTION_TMP, OFFSET_TMP.set(between(-0.05, 0.05), between(0.06, 0.2), between(-0.05, 0.05))),
        lifetimeSeconds: between(0.8, 1.4),
        size: scale * between(0.03, 0.055),
      });
    }
  }

  public update(deltaSeconds: number): void {
    this.fx.update(deltaSeconds);
    for (const channel of this.breathChannels) {
      channel.jet.update(deltaSeconds);
      channel.scorch.update(deltaSeconds);
      channel.light.update(deltaSeconds);
      if (!channel.jet.group.visible && !channel.scorch.mesh.visible) {
        channel.owner = null;
      }
    }
    for (const channel of this.allSpellChannels()) {
      channel.beam?.update(deltaSeconds);
      channel.arc?.update(deltaSeconds);
      channel.handOrb.update(deltaSeconds);
      channel.landingOrb.update(deltaSeconds);
      channel.burn.update(deltaSeconds);
      channel.light.update(deltaSeconds);
      const beamActive = channel.beam?.group.visible ?? false;
      const arcActive = channel.arc?.mesh.visible ?? false;
      if (
        !beamActive &&
        !arcActive &&
        !channel.handOrb.group.visible &&
        !channel.landingOrb.group.visible &&
        !channel.burn.mesh.visible
      ) {
        channel.owner = null;
      }
    }
    this.fire.update(deltaSeconds, this.camera);
    this.smoke.update(deltaSeconds, this.camera);
    this.spells.fey.update(deltaSeconds, this.camera);
    this.spells.shade.update(deltaSeconds, this.camera);
  }

  public clear(): void {
    for (const channel of this.breathChannels) {
      channel.jet.stop();
      channel.scorch.stop();
      channel.light.stop();
      channel.owner = null;
    }
    for (const channel of this.allSpellChannels()) {
      channel.beam?.stop();
      channel.arc?.stop();
      channel.handOrb.stop();
      channel.landingOrb.stop();
      channel.burn.stop();
      channel.light.stop();
      channel.owner = null;
    }
  }

  public dispose(): void {
    this.fx.dispose();
    for (const channel of this.breathChannels) {
      channel.jet.dispose();
      channel.scorch.dispose();
      channel.light.dispose();
    }
    for (const channel of this.allSpellChannels()) {
      channel.beam?.dispose();
      channel.arc?.dispose();
      channel.handOrb.dispose();
      channel.landingOrb.dispose();
      channel.burn.dispose();
      channel.light.dispose();
    }
    this.fire.dispose();
    this.smoke.dispose();
    this.spells.fey.dispose();
    this.spells.shade.dispose();
    this.root.removeFromParent();
  }

  private allSpellChannels(): SpellChannel[] {
    return [...this.spellChannels.fey, ...this.spellChannels.shade];
  }
}
