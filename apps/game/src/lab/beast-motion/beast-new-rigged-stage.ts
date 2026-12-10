import {
  AnimationMixer,
  Box3,
  Group,
  LoopOnce,
  LoopRepeat,
  Mesh,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Material,
  type Object3D,
} from "three";
import type { BeastMotionAction } from "@/three/structures/beast-motion";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { modelPath } from "@/three/utils/model-url";
import type { FamilyBeastLabelAnchor } from "./beast-family-stage";

type NewRiggedBeastGroup = "brute" | "floating" | "special";
export type NewRiggedBeastFilter = NewRiggedBeastGroup | "all";

interface NewRiggedBeast {
  readonly file: string;
  readonly name: string;
  readonly group: NewRiggedBeastGroup;
  /**
   * How fast the `idle` take plays by default. The exports' idles run 1.8 to 10 s and the short ones read as
   * fidgety, so each is slowed to a cycle of about 4 s; the GLB keeps its own timing.
   */
  readonly idleSpeed: number;
}

/** The second batch of Blender-rigged beasts, each exported with several takes of every action. */
const NEW_RIGGED_BEASTS: readonly NewRiggedBeast[] = [
  { file: "balrog", name: "Balrog", group: "brute", idleSpeed: 0.5 },
  { file: "cyclops", name: "Cyclops", group: "brute", idleSpeed: 0.75 },
  { file: "ettin", name: "Ettin", group: "brute", idleSpeed: 1 },
  { file: "golem", name: "Golem", group: "brute", idleSpeed: 1 },
  { file: "kappa", name: "Kappa", group: "brute", idleSpeed: 1 },
  { file: "minotaur", name: "Minotaur", group: "brute", idleSpeed: 0.45 },
  { file: "banshee", name: "Banshee", group: "floating", idleSpeed: 0.45 },
  { file: "lich", name: "Lich", group: "floating", idleSpeed: 0.45 },
  { file: "warlock", name: "Warlock", group: "floating", idleSpeed: 0.45 },
  { file: "ammit", name: "Ammit", group: "special", idleSpeed: 0.75 },
  { file: "basilisk", name: "Basilisk", group: "special", idleSpeed: 1 },
  { file: "hydra", name: "Hydra", group: "special", idleSpeed: 1 },
  { file: "kitsune", name: "Kitsune", group: "special", idleSpeed: 1 },
  { file: "tarrasque", name: "Tarrasque", group: "special", idleSpeed: 1 },
];

const NEW_RIGGED_BEAST_GROUPS: readonly NewRiggedBeastGroup[] = ["brute", "floating", "special"];
export const NEW_RIGGED_BEAST_FILTERS: readonly NewRiggedBeastFilter[] = ["all", ...NEW_RIGGED_BEAST_GROUPS];
export const NEW_RIGGED_BEAST_COUNT = NEW_RIGGED_BEASTS.length;

export const NEW_RIGGED_BEAST_FILTER_LABELS = {
  all: "All",
  brute: "Brute",
  floating: "Floating",
  special: "Special",
} satisfies Record<NewRiggedBeastFilter, string>;

/** Takes of an action are named `attack`, `attack_2`, ...; the order the lab lists them in. */
const CLIP_ACTION_ORDER = ["idle", "attack", "hit", "death"];
/**
 * The beasts come from Blender at different sizes; each is scaled so its idle pose stands this tall,
 * or, for a long beast, so its length reads at the same size.
 */
const STAGE_SIZE = 1.1;
const LENGTH_WEIGHT = 0.6;
const LABEL_GAP = 0.3;
const POSE_BOUNDS_TMP = new Box3();
const POSE_SIZE_TMP = new Vector3();
const SPACING = 1.9;
/** Rows run back to front: the special beasts are long, so they stand nearest the camera with room behind them. */
const ROW_Z: Record<NewRiggedBeastGroup, number> = { brute: -3, floating: 0, special: 3.2 };
const CROSSFADE_SECONDS = 0.18;
/** How long a one-shot take rests on its last frame before it plays again. */
const REPLAY_PAUSE_SECONDS = 0.7;

interface MountedNewRiggedBeast {
  readonly beast: NewRiggedBeast;
  readonly root: Object3D;
  readonly mixer: AnimationMixer;
  readonly clips: ReadonlyMap<string, AnimationAction>;
  readonly position: Vector3;
  /** Height of the idle pose on stage, for the name above it. */
  readonly height: number;
  playing: AnimationAction | null;
  restingFor: number;
}

const newRiggedBeastPath = (beast: NewRiggedBeast) =>
  modelPath(`frontier/rigged/${beast.group}/beast-${beast.file}.glb`);

const actionOfClip = (clipName: string): string => clipName.replace(/_\d+$/, "");
const takeOfClip = (clipName: string): number => Number(/_(\d+)$/.exec(clipName)?.[1] ?? 1);

/** Orders take names as idle, idle_2, attack, attack_2 ... attack_12, hit, death; unknown actions last. */
export function compareClipNames(a: string, b: string): number {
  const rank = (name: string) => {
    const index = CLIP_ACTION_ORDER.indexOf(actionOfClip(name));
    return index < 0 ? CLIP_ACTION_ORDER.length : index;
  };
  return rank(a) - rank(b) || takeOfClip(a) - takeOfClip(b) || a.localeCompare(b);
}

const isLoopingClip = (clipName: string) => actionOfClip(clipName) === "idle";

/**
 * Blender exports every take on one shared timeline, so `attack_3` starts seconds in;
 * shifting each take to start at zero lets it play at once and loop on its own length.
 */
export function startClipAtZero(clip: AnimationClip): AnimationClip {
  const start = Math.min(...clip.tracks.map((track) => track.times[0] ?? 0));
  if (start > 0) {
    // GLTFLoader hands every track read from one glTF sampler input the same times array, so shift each array once.
    const shifted = new Set<ArrayLike<number>>();
    for (const track of clip.tracks) {
      if (shifted.has(track.times)) continue;
      shifted.add(track.times);
      track.shift(-start);
    }
  }
  clip.resetDuration();
  return clip;
}

function prepareMeshes(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.castShadow = true;
    // A skinned mesh's bounds are its rest pose's, so a beast that lunges or falls would be culled mid-clip.
    node.frustumCulled = false;
  });
}

function disposeMeshes(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && typeof value === "object" && "isTexture" in value) (value as { dispose(): void }).dispose();
      }
      material.dispose();
    }
  });
}

/** The size of a beast in its first idle frame, at scale 1: a rest pose's spread arms would overstate it. */
function measureIdlePose(root: Object3D, mixer: AnimationMixer, idle: AnimationAction | undefined): Vector3 {
  idle?.play();
  mixer.update(0);
  root.updateMatrixWorld(true);
  POSE_BOUNDS_TMP.setFromObject(root, true).getSize(POSE_SIZE_TMP);
  idle?.stop();
  return POSE_SIZE_TMP.clone();
}

function rowPositionX(index: number, rowLength: number): number {
  return index * SPACING - ((rowLength - 1) * SPACING) / 2;
}

/** The new beasts in rows by group, each able to play any take of its actions by name. */
export class BeastNewRiggedStage {
  public readonly group = new Group();
  private readonly mounted: MountedNewRiggedBeast[] = [];
  private generation = 0;
  private clipName = "idle";
  /** The lab's playback rate, on top of each beast's own idle speed. */
  private playbackSpeed = 1;

  public async load(filter: NewRiggedBeastFilter, sampleGroundY: (x: number, z: number) => number): Promise<void> {
    const token = ++this.generation;
    const beasts = NEW_RIGGED_BEASTS.filter((beast) => filter === "all" || beast.group === filter);
    const gltfs = await Promise.all(beasts.map((beast) => gltfLoader.loadAsync(newRiggedBeastPath(beast))));
    if (token !== this.generation) return;

    this.clear();
    const rows = filter === "all" ? NEW_RIGGED_BEAST_GROUPS : [filter];
    for (const row of rows) {
      const members = beasts.filter((beast) => beast.group === row);
      const z = filter === "all" ? ROW_Z[row] : 0;
      members.forEach((beast, index) => {
        const gltf = gltfs[beasts.indexOf(beast)];
        const x = rowPositionX(index, members.length);
        this.mount(beast, gltf.scene, gltf.animations, new Vector3(x, sampleGroundY(x, z), z));
      });
    }
    this.playClip(this.clipName);
  }

  private mount(beast: NewRiggedBeast, root: Object3D, animations: AnimationClip[], position: Vector3): void {
    prepareMeshes(root);
    const mixer = new AnimationMixer(root);
    const clips = new Map(animations.map((clip) => [clip.name, mixer.clipAction(startClipAtZero(clip))]));
    const pose = measureIdlePose(root, mixer, clips.get("idle"));
    const scale = STAGE_SIZE / Math.max(pose.y, Math.max(pose.x, pose.z) * LENGTH_WEIGHT);
    root.scale.setScalar(scale);
    root.position.copy(position);
    this.group.add(root);
    this.mounted.push({ beast, root, mixer, clips, position, height: pose.y * scale, playing: null, restingFor: 0 });
  }

  /** Every take name any shown beast has, in lab order. */
  public getClipNames(): string[] {
    const names = new Set(this.mounted.flatMap((beast) => [...beast.clips.keys()]));
    return [...names].sort(compareClipNames);
  }

  /** Plays the named take on every beast; one without it plays the first take of the same action, else its idle. */
  public playClip(clipName: string): void {
    this.clipName = clipName;
    for (const beast of this.mounted) {
      const next = beast.clips.get(clipName) ?? beast.clips.get(actionOfClip(clipName)) ?? beast.clips.get("idle");
      if (!next) continue;
      this.start(beast, next, isLoopingClip(next.getClip().name));
    }
  }

  /** Plays the first take of an action, as the other showcases do. */
  public triggerAction(action: BeastMotionAction): void {
    this.playClip(action);
  }

  /** Sets the lab's playback rate and applies it at once to the takes playing. */
  public setPlaybackSpeed(speed: number): void {
    this.playbackSpeed = speed;
    for (const beast of this.mounted) {
      if (beast.playing) beast.playing.timeScale = this.resolveTimeScale(beast, beast.playing);
    }
  }

  private resolveTimeScale(mounted: MountedNewRiggedBeast, action: AnimationAction): number {
    const ownSpeed = action.getClip().name === "idle" ? mounted.beast.idleSpeed : 1;
    return ownSpeed * this.playbackSpeed;
  }

  private start(beast: MountedNewRiggedBeast, next: AnimationAction, looping: boolean): void {
    next.reset();
    next.timeScale = this.resolveTimeScale(beast, next);
    next.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1);
    next.clampWhenFinished = !looping;
    if (beast.playing && beast.playing !== next) next.crossFadeFrom(beast.playing, CROSSFADE_SECONDS, false);
    next.play();
    beast.playing = next;
    beast.restingFor = 0;
  }

  public update(deltaSeconds: number): void {
    for (const beast of this.mounted) {
      beast.mixer.update(deltaSeconds);
      this.replayFinishedTake(beast, deltaSeconds);
    }
  }

  /** A one-shot take plays again after a short rest, so attack, hit and death can be watched on repeat. */
  private replayFinishedTake(beast: MountedNewRiggedBeast, deltaSeconds: number): void {
    const { playing } = beast;
    if (!playing || playing.loop === LoopRepeat || playing.isRunning()) return;
    beast.restingFor += deltaSeconds;
    if (beast.restingFor < REPLAY_PAUSE_SECONDS) return;
    this.start(beast, playing, false);
  }

  public getLabelAnchors(): FamilyBeastLabelAnchor[] {
    return this.mounted.map((beast) => ({
      name: beast.beast.name,
      position: new Vector3(beast.position.x, beast.position.y + beast.height + LABEL_GAP, beast.position.z),
    }));
  }

  public clear(): void {
    while (this.mounted.length > 0) {
      const beast = this.mounted.pop()!;
      beast.mixer.stopAllAction();
      this.group.remove(beast.root);
      disposeMeshes(beast.root);
    }
  }

  public dispose(): void {
    this.generation++;
    this.clear();
    this.group.removeFromParent();
  }
}
