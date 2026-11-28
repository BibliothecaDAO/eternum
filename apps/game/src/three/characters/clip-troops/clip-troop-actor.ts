import {
  AnimationMixer,
  Color,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  type AnimationAction,
  type AnimationClip,
  type ColorRepresentation,
  type Group,
  type Material,
  type Object3D,
} from "three";
import { clone as cloneSkinnedScene } from "three/addons/utils/SkeletonUtils.js";
import { OWNER_CLOTH_COLOR, createTripoModelMaterial } from "../../materials/tripo-model-material";
import { disposeSkinnedSceneTemplates } from "../skinned-asset-resources";
import { gltfLoader } from "../../utils/gltf-loader";
import { modelPath } from "../../utils/model-url";
import type { ClipTroopModel } from "./clip-troop-models";
import { findShieldLogo, type ShieldLogo } from "./shield-logo";

/** The clip a troop stands in, and the one it keeps when it lacks the clip asked for. */
export const RESTING_CLIP = "idle";
/** The clips a troop repeats for as long as it is asked; every other clip is one action, played once. */
const LOOPING_CLIPS: ReadonlySet<string> = new Set([RESTING_CLIP, "walk", "run"]);
/** The clip a troop does not get up from: it stays on its last frame. */
const FINAL_CLIP = "death";
const CROSSFADE_SECONDS = 0.2;

/** The head pieces a troop file may carry, by node name; a troop carrying several wears one at a time. */
export const HEADGEARS = ["helmet", "hood"] as const;
export type Headgear = (typeof HEADGEARS)[number];
export const DEFAULT_HEADGEAR: Headgear = "helmet";

/** A troop file decoded once: every actor of that troop is a copy of its scene and plays its clips. */
export interface ClipTroopTemplate {
  scene: Group;
  clips: readonly AnimationClip[];
  model: ClipTroopModel;
  /** Releases the meshes and textures every actor of this troop shares; its actors are disposed first. */
  dispose(): void;
}

export async function loadClipTroopTemplate(model: ClipTroopModel): Promise<ClipTroopTemplate> {
  const gltf = await gltfLoader.loadAsync(modelPath(model.file));
  gltf.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    // A skinned mesh's bounds are its rest pose's: a clip that leaves them would be culled mid-motion.
    object.frustumCulled = false;
    object.material = dressAsMapModel(object.material);
  });
  const scene = gltf.scene;
  return { scene, clips: gltf.animations, model, dispose: () => disposeSkinnedSceneTemplates([scene]) };
}

/** Gives an opaque surface the map's own model shading (graded colour, rim light); a decal keeps the file's. */
function dressAsMapModel(source: Material): Material {
  if (!(source instanceof MeshStandardMaterial) || source.transparent) return source;
  // A troop's blue cloth is dyed its owner's colour, as the other army models' is.
  source.userData.ownershipCloth = true;
  const dressed = createTripoModelMaterial(source);
  source.dispose();
  return dressed;
}

/** One troop standing on the map or in the lab: its own skeleton and pose over the template's shared meshes. */
export class ClipTroopActor {
  readonly object: Group;
  readonly clipNames: readonly string[];
  private readonly mixer: AnimationMixer;
  private readonly actions: Map<string, AnimationAction>;
  private readonly headgear: Map<Headgear, Object3D>;
  private readonly shieldLogo: ShieldLogo | null;
  /** Undyed until the troop's owner is known. */
  private readonly clothColor = new Color(0xffffff);
  private playing: AnimationAction | null = null;
  private fallen = false;

  /** `onRest` is called each time the troop finishes a one-off clip and stands at rest again. */
  constructor(
    template: ClipTroopTemplate,
    private readonly onRest?: () => void,
  ) {
    this.object = cloneSkinnedScene(template.scene) as Group;
    this.object.scale.setScalar(template.model.worldScale);
    this.object.traverse((object) => {
      if (object instanceof Mesh) object.userData[OWNER_CLOTH_COLOR] = this.clothColor;
    });
    this.mixer = new AnimationMixer(this.object);
    this.actions = new Map(template.clips.map((clip) => [clip.name, createClipAction(this.mixer, clip)]));
    this.clipNames = [...this.actions.keys()];
    this.headgear = findHeadgear(this.object);
    this.shieldLogo = findShieldLogo(this.object);
    this.mixer.addEventListener("finished", ({ action }) => this.returnToRest(action));
    this.wear(DEFAULT_HEADGEAR);
    this.play(RESTING_CLIP);
  }

  get isResting(): boolean {
    return this.playing === this.actions.get(RESTING_CLIP);
  }

  /** Whether the troop is in a clip it repeats (standing, walking, running), not in the middle of one action. */
  get isLocomoting(): boolean {
    return this.playing !== null && LOOPING_CLIPS.has(this.playing.getClip().name);
  }

  /** Whether the troop lies dead: its last clip is over, or its file has none to play. */
  get hasFallen(): boolean {
    return this.fallen;
  }

  get playingClip(): string | null {
    return this.playing?.getClip().name ?? null;
  }

  /** Plays this clip, or keeps the troop at rest when its file lacks it. */
  play(clip: string): void {
    const next = this.actions.get(clip) ?? this.actions.get(RESTING_CLIP);
    if (!next || next === this.playing) return;
    next.reset().play();
    if (this.playing) this.playing.crossFadeTo(next, CROSSFADE_SECONDS, false);
    this.playing = next;
  }

  /** Kills the troop: it plays the clip it does not get up from; a troop without one has fallen at once. */
  fall(): void {
    if (this.actions.has(FINAL_CLIP)) this.play(FINAL_CLIP);
    else this.fallen = true;
  }

  update(deltaSeconds: number): void {
    this.mixer.update(deltaSeconds);
  }

  /** Puts this head piece on a troop that carries a choice; a troop with a single piece keeps it. */
  wear(headgear: Headgear): void {
    if (this.headgear.size < 2) return;
    this.headgear.forEach((piece, name) => {
      piece.visible = name === headgear;
    });
  }

  /** Draws this artwork on the troop's shield, or leaves it bare when there is none. */
  emblazon(artwork: CanvasImageSource | null): void {
    this.shieldLogo?.show(artwork);
  }

  /** Dyes the troop's cloth its owner's colour. */
  dye(color: ColorRepresentation): void {
    this.clothColor.set(color);
  }

  setCastShadow(enabled: boolean): void {
    this.object.traverse((object) => {
      if (object instanceof Mesh) object.castShadow = enabled;
    });
  }

  /** Releases what this troop alone owns; the meshes and textures belong to the template. */
  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.object);
    this.shieldLogo?.dispose();
    this.object.removeFromParent();
  }

  private returnToRest(finished: AnimationAction): void {
    if (finished !== this.playing) return;
    if (finished.getClip().name === FINAL_CLIP) {
      this.fallen = true;
      return;
    }
    this.play(RESTING_CLIP);
    this.onRest?.();
  }
}

function createClipAction(mixer: AnimationMixer, clip: AnimationClip): AnimationAction {
  const action = mixer.clipAction(clip);
  if (LOOPING_CLIPS.has(clip.name)) return action.setLoop(LoopRepeat, Infinity);
  action.setLoop(LoopOnce, 1);
  // A finished action holds its last frame, so the fade back to rest starts from the pose the action ended on.
  action.clampWhenFinished = true;
  return action;
}

function findHeadgear(troop: Object3D): Map<Headgear, Object3D> {
  const found = new Map<Headgear, Object3D>();
  troop.traverse((object) => {
    const headgear = HEADGEARS.find((name) => name === object.name.toLowerCase());
    if (headgear) found.set(headgear, object);
  });
  return found;
}
