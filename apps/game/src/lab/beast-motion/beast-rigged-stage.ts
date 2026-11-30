import {
  AnimationMixer,
  Group,
  LoopOnce,
  LoopRepeat,
  Mesh,
  Vector3,
  type AnimationAction,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
} from "three";
import type { BeastMotionAction } from "@/three/structures/beast-motion";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { modelPath } from "@/three/utils/model-url";
import type { FamilyBeastLabelAnchor } from "./beast-family-stage";
import { resolveClip } from "./beast-clip-variants";
import { RiggedBeastEffects, type SpellSchool } from "./beast-rigged-effects";

/** What a beast's attack clip shows, each moment in seconds of that clip, read from the clip itself. */
type AttackEffect =
  /** A blow landing at `point`, in the model's own units, when the beast reaches farthest forward. */
  | { readonly kind: "blow"; readonly at: number; readonly point: readonly [number, number, number] }
  /** Fire from the mouth, at `mouth` in the head bone's own space, while the head is thrust forward. */
  | {
      readonly kind: "breath";
      readonly bone: string;
      readonly mouth: readonly [number, number, number];
      readonly from: number;
      readonly to: number;
    }
  /** A spell gathered in the hand from `chargeFrom`, let go at `releaseAt`, when the arm is at full reach, until `endAt`. */
  | {
      readonly kind: "spell";
      readonly school: SpellSchool;
      readonly bone: string;
      readonly chargeFrom: number;
      readonly releaseAt: number;
      readonly endAt: number;
    };

interface RiggedBeast {
  readonly file: string;
  readonly name: string;
  readonly scale: number;
  readonly attack: AttackEffect;
  /** Effects of the other attack clips, by clip name; a variant not listed here plays without effect. */
  readonly attackVariants?: Readonly<Record<string, AttackEffect>>;
  /** The moment of the death clip at which the body is down. */
  readonly fall: number;
  /** Motes drifting round the body at all times, for a beast made of magic. */
  readonly aura?: { readonly school: SpellSchool; readonly bone: string };
}

/** Beasts rigged and animated by hand in Blender, shown beside the shader-animated ones to judge the gain. */
const RIGGED_BEASTS: readonly RiggedBeast[] = [
  {
    file: "brute",
    name: "Horned brute",
    scale: 1.35,
    attack: { kind: "blow", at: 1.33, point: [-0.142, 0.143, 0.696] },
    fall: 2.27,
  },
  {
    file: "golem",
    name: "Golem",
    scale: 1.5,
    attack: { kind: "blow", at: 1.33, point: [-0.145, 0.343, 0.756] },
    fall: 2.6,
  },
  {
    file: "dragon",
    name: "Dragon",
    scale: 1.35,
    attack: { kind: "breath", bone: "mixamorigHead", mouth: [10.7, 5.3, -5.9], from: 0.85, to: 1.85 },
    fall: 2.6,
  },
  {
    file: "dark-fey",
    name: "Fairy",
    scale: 0.75,
    attack: {
      kind: "spell",
      school: "fey",
      bone: "mixamorigRightHandMiddle1",
      chargeFrom: 0.45,
      releaseAt: 1.0,
      endAt: 1.55,
    },
    fall: 2.73,
    aura: { school: "fey", bone: "mixamorigSpine2" },
  },
  {
    file: "wraith",
    name: "Wraith",
    scale: 1,
    attack: {
      kind: "spell",
      school: "shade",
      bone: "mixamorigRightHandMiddle1",
      chargeFrom: 0.5,
      releaseAt: 1.05,
      endAt: 1.6,
    },
    fall: 2.87,
    aura: { school: "shade", bone: "mixamorigSpine2" },
  },
  {
    file: "orc",
    name: "Orc",
    // The orc model stands 0.57 tall; 1.7 brings it to the brute's height on the stage.
    scale: 1.7,
    // The mace head reaches the ground in front of its right side at frame 29 of the 30 fps clip.
    attack: { kind: "blow", at: 0.97, point: [0.329, 0.077, 0.374] },
    // The first time the mace head reaches the ground in each variant, measured in the clip like the base attack.
    attackVariants: {
      attack_2: { kind: "blow", at: 1.5, point: [-0.029, 0.034, -0.254] },
      attack_3: { kind: "blow", at: 2.73, point: [0.057, 0.001, 0.721] },
    },
    fall: 1.47,
  },
];

export const RIGGED_BEAST_COUNT = RIGGED_BEASTS.length;

/** The clip names one rigged beast's GLB carries. */
export interface RiggedBeastClips {
  readonly name: string;
  readonly clips: readonly string[];
}

const SPACING = 1.8;
const CROSSFADE_SECONDS = 0.18;
/** A rigged beast stands with its front on +Z, toward the camera. */
const FORWARD = new Vector3(0, 0, 1);
const BREATH_DIRECTION = new Vector3(0, -0.32, 1).normalize();
const SPELL_DIRECTION = new Vector3(0, -0.3, 1).normalize();
/** How far a spell carries before it spends itself, for a beast of scale 1. */
const SPELL_REACH = 3;
const POINT_TMP = new Vector3();
const SNOUT_TMP = new Vector3();
const TARGET_TMP = new Vector3();

interface MountedRiggedBeast {
  readonly beast: RiggedBeast;
  readonly root: Object3D;
  readonly mixer: AnimationMixer;
  /** Every clip of the GLB, by its name. */
  readonly clips: Readonly<Record<string, AnimationAction>>;
  readonly position: Vector3;
  /** The bones attack effects leave from, for a breath or a spell, by bone name. */
  readonly bones: Readonly<Record<string, Object3D>>;
  readonly auraBone: Object3D | null;
  playing: AnimationAction | null;
  /** The name of the clip now playing, and whether it stands in for a variant the beast lacks. */
  playingName: string | null;
  fallback: boolean;
  /** Whether the clip now playing has already shown its one-off effect, so one play shows it once. */
  effectShown: boolean;
}

const riggedBeastPath = (file: string) => modelPath(`frontier/rigged/beast-${file}.glb`);

function requireBone(root: Object3D, bone: string, beast: RiggedBeast): Object3D {
  const found = root.getObjectByName(bone);
  if (!found) throw new Error(`Rigged beast ${beast.file} has no bone named ${bone}`);
  return found;
}

function prepareRiggedMeshes(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.castShadow = true;
    // A skinned mesh's bounds are its rest pose's, so a beast that lunges or falls would be culled mid-clip.
    node.frustumCulled = false;
    const material = node.material as Material;
    material.transparent = false;
    material.depthWrite = true;
  });
}

function disposeRiggedMeshes(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    const material = node.material as Material & { map?: { dispose(): void } | null };
    material.map?.dispose();
    material.dispose();
  });
}

export class BeastRiggedStage {
  public readonly group = new Group();
  private readonly mounted: MountedRiggedBeast[] = [];
  private readonly effects: RiggedBeastEffects;
  private generation = 0;

  constructor(scene: Scene, camera: Camera) {
    this.effects = new RiggedBeastEffects(scene, camera);
  }

  public async load(sampleGroundY: (x: number, z: number) => number): Promise<void> {
    const token = ++this.generation;
    const gltfs = await Promise.all(RIGGED_BEASTS.map((beast) => gltfLoader.loadAsync(riggedBeastPath(beast.file))));
    if (token !== this.generation) return;

    this.clear();
    const halfSpan = ((RIGGED_BEASTS.length - 1) * SPACING) / 2;
    RIGGED_BEASTS.forEach((beast, index) => {
      const gltf = gltfs[index];
      const x = index * SPACING - halfSpan;
      const groundY = sampleGroundY(x, 0);
      const root = gltf.scene;
      root.position.set(x, groundY, 0);
      root.scale.setScalar(beast.scale);
      prepareRiggedMeshes(root);

      const mixer = new AnimationMixer(root);
      const clips: Record<string, AnimationAction> = {};
      for (const clip of gltf.animations) {
        clips[clip.name] = mixer.clipAction(clip);
      }
      const bones: Record<string, Object3D> = {};
      for (const effect of [beast.attack, ...Object.values(beast.attackVariants ?? {})]) {
        if (effect.kind !== "blow") bones[effect.bone] = requireBone(root, effect.bone, beast);
      }
      this.group.add(root);
      this.mounted.push({
        beast,
        root,
        mixer,
        clips,
        position: new Vector3(x, groundY, 0),
        bones,
        auraBone: beast.aura ? requireBone(root, beast.aura.bone, beast) : null,
        playing: null,
        playingName: null,
        fallback: false,
        effectShown: false,
      });
    });
    this.triggerAction(this.action, this.variant);
    this.notifyClips();
  }

  private action: BeastMotionAction = "idle";
  private variant = "";
  private clipsListener: ((clips: RiggedBeastClips[]) => void) | null = null;

  /** Called with every beast's clip names each time the stage is loaded. */
  public onClips(listener: ((clips: RiggedBeastClips[]) => void) | null): void {
    this.clipsListener = listener;
    if (listener && this.mounted.length > 0) this.notifyClips();
  }

  public getClips(): RiggedBeastClips[] {
    return this.mounted.map(({ beast, clips }) => ({ name: beast.name, clips: Object.keys(clips) }));
  }

  private notifyClips(): void {
    this.clipsListener?.(this.getClips());
  }

  /**
   * Starts a clip on every beast: `variant` (a clip name, "" for the action's base clip) where the beast has it,
   * the action's base clip otherwise. One still playing its one-shot clip keeps it, so a repeated trigger loops it whole.
   */
  public triggerAction(action: BeastMotionAction, variant = ""): void {
    this.action = action;
    this.variant = variant;
    for (const beast of this.mounted) {
      const choice = resolveClip(Object.keys(beast.clips), action, variant);
      const next = choice.clip ? beast.clips[choice.clip] : undefined;
      if (!next) continue;
      const busy = beast.playing === next && next.isRunning();
      if (busy) continue;
      const looping = next === beast.clips.idle;
      next.reset();
      next.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1);
      next.clampWhenFinished = !looping;
      if (beast.playing && beast.playing !== next) next.crossFadeFrom(beast.playing, CROSSFADE_SECONDS, false);
      next.play();
      beast.playing = next;
      beast.playingName = choice.clip;
      beast.fallback = choice.fallback;
      beast.effectShown = false;
    }
  }

  public update(deltaSeconds: number): void {
    for (const beast of this.mounted) {
      beast.mixer.update(deltaSeconds);
      if (deltaSeconds <= 0) continue;
      this.showAura(beast, deltaSeconds);
      this.showAttack(beast, deltaSeconds);
      this.showFall(beast);
    }
    this.effects.update(deltaSeconds);
  }

  private showAura(mounted: MountedRiggedBeast, deltaSeconds: number): void {
    const { beast, auraBone } = mounted;
    if (!beast.aura || !auraBone) return;
    this.effects.shimmer(beast.aura.school, auraBone.getWorldPosition(POINT_TMP), beast.scale, deltaSeconds);
  }

  private showAttack(mounted: MountedRiggedBeast, deltaSeconds: number): void {
    const { beast, playing, playingName } = mounted;
    if (!playing || !playingName || !playing.isRunning()) return;
    const attack = playingName === "attack" ? beast.attack : beast.attackVariants?.[playingName];
    if (!attack) return;
    const { scale } = beast;
    const seconds = playing.time;

    if (attack.kind === "blow") {
      if (mounted.effectShown || seconds < attack.at) return;
      mounted.effectShown = true;
      const [x, y, z] = attack.point;
      this.effects.impact(
        POINT_TMP.set(x, y, z).multiplyScalar(scale).add(mounted.position),
        FORWARD,
        scale,
        "physical",
      );
      return;
    }
    const attackBone = mounted.bones[attack.bone];
    if (!attackBone) return;
    if (attack.kind === "breath") {
      if (seconds < attack.from || seconds > attack.to) return;
      const [x, y, z] = attack.mouth;
      const mouth = attackBone.localToWorld(POINT_TMP.set(x, y, z));
      // The fire follows the snout: the line from the head's joint to the mouth, dipped toward the ground ahead.
      const snout = attackBone.getWorldPosition(SNOUT_TMP).sub(mouth).negate().normalize();
      this.effects.breathe(
        mouth,
        snout.lerp(BREATH_DIRECTION, 0.5).normalize(),
        scale,
        mounted.position.y,
        deltaSeconds,
      );
      return;
    }
    const origin = attackBone.getWorldPosition(POINT_TMP);
    if (seconds < attack.chargeFrom || seconds > attack.endAt) return;
    if (seconds < attack.releaseAt) {
      this.effects.charge(attack.school, origin, scale, deltaSeconds);
      return;
    }
    const target = this.resolveSpellTarget(origin, mounted);
    this.effects.channel(attack.school, origin, target, scale, deltaSeconds, !mounted.effectShown);
    mounted.effectShown = true;
  }

  /** Where a spell thrown from `hand` lands: the ground ahead of the beast, or the end of its reach. */
  private resolveSpellTarget(hand: Readonly<Vector3>, mounted: MountedRiggedBeast): Vector3 {
    const toGround = (hand.y - mounted.position.y) / -SPELL_DIRECTION.y;
    const reach = Math.min(toGround, SPELL_REACH * mounted.beast.scale);
    return TARGET_TMP.copy(hand).addScaledVector(SPELL_DIRECTION, reach);
  }

  private showFall(mounted: MountedRiggedBeast): void {
    const { beast, playing, playingName } = mounted;
    // The fall time is the base death clip's; another death variant shows no dust.
    if (mounted.effectShown || !playing || playingName !== "death" || playing.time < beast.fall) return;
    mounted.effectShown = true;
    this.effects.dust(mounted.position, beast.scale);
  }

  public getLabelAnchors(): FamilyBeastLabelAnchor[] {
    return this.mounted.map((beast) => ({
      name: beast.fallback ? `${beast.beast.name} · ${beast.playingName} (no ${this.variant})` : beast.beast.name,
      position: new Vector3(beast.position.x, beast.position.y + 1.75, beast.position.z),
    }));
  }

  public clear(): void {
    this.effects.clear();
    while (this.mounted.length > 0) {
      const beast = this.mounted.pop()!;
      beast.mixer.stopAllAction();
      this.group.remove(beast.root);
      disposeRiggedMeshes(beast.root);
    }
  }

  public dispose(): void {
    this.generation++;
    this.clear();
    this.effects.dispose();
    this.group.removeFromParent();
  }
}
