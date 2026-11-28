import { Vector3, type Camera, type Scene } from "three";
import type { WorldFxPalette } from "@/three/fx/world-fx-materials";
import { WorldFxParticlePool, type WorldFxParticleSpawn } from "@/three/fx/world-fx-pools";
import { createWorldFxRuntime, type WorldFxRuntime, type WorldFxTone } from "@/three/fx/world-fx-runtime";
import {
  EffectLight,
  FireJet,
  GlowOrb,
  GroundGlow,
  LightningArc,
  NovaBeam,
  type SpellColours,
} from "./beast-rigged-vfx";

/**
 * The attack effects of the rigged beasts: fire breathed from a mouth, a spell charged in a hand then thrown, motes
 * drifting round a body. Each is the game's own particle pools driven the way a cast ability is staged: charge, release,
 * travel, impact.
 */

export type SpellSchool = "fey" | "shade";

const SPELL_COLOURS: Record<SpellSchool, SpellColours> = {
  fey: { halo: "#b77dff", body: "#2fd2ff", core: "#fff0ff" },
  shade: { halo: "#6d2bff", body: "#5cffb4", core: "#eafff5" },
};

const FIRE_COLOURS: SpellColours = { halo: "#ff3d08", body: "#ff7a1a", core: "#ffe9a8" };

const spellPalette = (school: SpellSchool): WorldFxPalette => ({
  dim: SPELL_COLOURS[school].body,
  bright: SPELL_COLOURS[school].core,
});

const FIRE_CAPACITY = 1_024;
const SPELL_CAPACITY = 512;
const SMOKE_CAPACITY = 128;
/** How long the dragon's fire reaches, for a beast of scale 1. */
const FIRE_JET_LENGTH = 1.25;

const DIRECTION_TMP = new Vector3();
const OFFSET_TMP = new Vector3();

/** How many particles a rate emits this frame: its whole part, and one more as often as its fraction asks. */
const emissionCount = (perSecond: number, deltaSeconds: number): number =>
  Math.floor(perSecond * deltaSeconds + Math.random());

const between = (low: number, high: number): number => low + Math.random() * (high - low);

/** A random direction, every one as likely as another. */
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

export class RiggedBeastEffects {
  private readonly fx: WorldFxRuntime;
  private readonly fire = new WorldFxParticlePool("additive", FIRE_CAPACITY);
  private readonly smoke = new WorldFxParticlePool("smoke", SMOKE_CAPACITY);
  private readonly spells: Record<SpellSchool, WorldFxParticlePool> = {
    fey: new WorldFxParticlePool("additive", SPELL_CAPACITY, spellPalette("fey")),
    shade: new WorldFxParticlePool("additive", SPELL_CAPACITY, spellPalette("shade")),
  };
  /** The light held in the casting hand, and the light burning where the spell lands. */
  private readonly handOrbs: Record<SpellSchool, GlowOrb> = {
    fey: new GlowOrb(SPELL_COLOURS.fey),
    shade: new GlowOrb(SPELL_COLOURS.shade),
  };
  private readonly landingOrbs: Record<SpellSchool, GlowOrb> = {
    fey: new GlowOrb(SPELL_COLOURS.fey),
    shade: new GlowOrb(SPELL_COLOURS.shade),
  };
  private readonly beam = new NovaBeam(SPELL_COLOURS.fey);
  private readonly arc = new LightningArc(SPELL_COLOURS.shade);
  private readonly scorch = new GroundGlow(FIRE_COLOURS);
  private readonly fireLight = new EffectLight(FIRE_COLOURS.body, 14, 0.35);
  private readonly burns: Record<SpellSchool, GroundGlow> = {
    fey: new GroundGlow(SPELL_COLOURS.fey),
    shade: new GroundGlow(SPELL_COLOURS.shade),
  };
  private readonly spellLights: Record<SpellSchool, EffectLight> = {
    fey: new EffectLight(SPELL_COLOURS.fey.body, 12, 0.15),
    shade: new EffectLight(SPELL_COLOURS.shade.halo, 16, 0.7),
  };
  private readonly jet = new FireJet();
  private seed = 1;

  constructor(
    scene: Scene,
    private readonly camera: Camera,
  ) {
    this.fx = createWorldFxRuntime({ scene, camera });
    scene.add(this.fire.mesh, this.smoke.mesh, this.spells.fey.mesh, this.spells.shade.mesh, this.jet.group);
    scene.add(this.beam.group, this.arc.mesh);
    for (const orb of this.orbs()) scene.add(orb.group);
    scene.add(this.scorch.mesh, this.burns.fey.mesh, this.burns.shade.mesh);
    scene.add(this.fireLight.light, this.spellLights.fey.light, this.spellLights.shade.light);
  }

  /** A blow landing: the game's impact, a ring, sparks and smoke. */
  public impact(position: Readonly<Vector3>, normal: Readonly<Vector3>, scale: number, tone: WorldFxTone): void {
    this.fx.emit({ kind: "impact", position, normal, scale, seed: this.seed++, tone });
  }

  /** A body coming down: dust thrown out low round it. */
  public dust(position: Readonly<Vector3>, scale: number): void {
    this.fx.emit({ kind: "burst", count: 14, position, scale, seed: this.seed++ });
  }

  /** One frame of fire breath: the jet from the mouth, embers thrown ahead of it, smoke where it thins. */
  public breathe(
    mouth: Readonly<Vector3>,
    direction: Readonly<Vector3>,
    scale: number,
    groundY: number,
    deltaSeconds: number,
  ): void {
    const length = scale * FIRE_JET_LENGTH;
    this.jet.burn(mouth, direction, length);
    this.fireLight.shine(DIRECTION_TMP.copy(mouth).addScaledVector(direction, length * 0.5));
    const toGround = (mouth.y - groundY) / -direction.y;
    if (toGround > 0 && toGround < length * 1.15) {
      DIRECTION_TMP.copy(mouth).addScaledVector(direction, toGround);
      this.scorch.burn(DIRECTION_TMP.setY(groundY), scale * 0.6);
    }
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

  /** One frame of a spell gathering: motes drawn into the hand round a bright core. */
  public charge(school: SpellSchool, hand: Readonly<Vector3>, scale: number, deltaSeconds: number): void {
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
    this.handOrbs[school].shine(hand, scale * 0.13);
  }

  /**
   * One frame of the spell let go, from the hand to where it lands: the fairy's is a beam of light, the wraith's is
   * lightning. `landing` is true on the frame it first reaches its target, which is struck once.
   */
  public channel(
    school: SpellSchool,
    hand: Readonly<Vector3>,
    target: Readonly<Vector3>,
    scale: number,
    deltaSeconds: number,
    landing: boolean,
  ): void {
    if (school === "fey") this.beam.hold(hand, target, scale * 1.7);
    else this.arc.strike(hand, target, this.camera, scale * 0.16, deltaSeconds);
    this.handOrbs[school].shine(hand, scale * 0.17);
    this.landingOrbs[school].shine(target, scale * 0.3);
    this.burns[school].burn(target, scale * 0.85);
    this.spellLights[school].shine(DIRECTION_TMP.copy(target).setY(target.y + scale * 0.35));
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

  /** One frame of the motes that drift up round a magical body. */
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
    this.jet.update(deltaSeconds);
    this.beam.update(deltaSeconds);
    this.arc.update(deltaSeconds);
    for (const orb of this.orbs()) orb.update(deltaSeconds);
    for (const glow of this.grounded()) glow.update(deltaSeconds);
    this.fire.update(deltaSeconds, this.camera);
    this.smoke.update(deltaSeconds, this.camera);
    this.spells.fey.update(deltaSeconds, this.camera);
    this.spells.shade.update(deltaSeconds, this.camera);
  }

  /** Puts out what is being cast; the particles already out fade by themselves. */
  public clear(): void {
    this.jet.stop();
    this.beam.stop();
    this.arc.stop();
    for (const orb of this.orbs()) orb.stop();
    for (const glow of this.grounded()) glow.stop();
  }

  public dispose(): void {
    this.fx.dispose();
    this.jet.dispose();
    this.beam.dispose();
    this.arc.dispose();
    for (const orb of this.orbs()) orb.dispose();
    for (const glow of this.grounded()) glow.dispose();
    this.fire.dispose();
    this.smoke.dispose();
    this.spells.fey.dispose();
    this.spells.shade.dispose();
  }

  /** The glows on the ground and the lights they throw. */
  private grounded(): Array<GroundGlow | EffectLight> {
    return [this.scorch, this.fireLight, ...Object.values(this.burns), ...Object.values(this.spellLights)];
  }

  private orbs(): GlowOrb[] {
    return [...Object.values(this.handOrbs), ...Object.values(this.landingOrbs)];
  }
}
