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
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinnedScene } from "three/addons/utils/SkeletonUtils.js";
import {
  ARMOUR_TINT,
  OWNER_CLOTH_COLOR,
  createTripoModelMaterial,
  isTripoTroopNodeMaterial,
  lightTroopMaterialForMap,
} from "../../materials/tripo-model-material";
import { disposeSceneTemplates } from "@/three/utils/scene-templates";
import { gltfLoader } from "../../utils/gltf-loader";
import { modelPath } from "../../utils/model-url";
import { qualityModelPath } from "../../utils/quality-model";
import { releaseDrawnObject } from "../../utils/release-drawn-object";
import { sharedByKey } from "../../utils/shared-by-key";
import { portraitOf, TROOP_CLIPS, type ClipTroopModel } from "./clip-troop-models";
import { findShieldLogo, type ShieldLogo } from "./shield-logo";
import type { FighterTiming } from "../../combat/fight-choreography";
import { FightMotion } from "../../combat/fight-motion";
import type { goToFoe, WalkUp } from "../../combat/walk-up";
import { fallLandsTime, strikeHitTime } from "../../utils/clip-moments";
import { clipVariantsOf } from "../clip-variants";

export const RESTING_CLIP = TROOP_CLIPS.rest;
export const LOOPING_TROOP_CLIPS: ReadonlySet<string> = new Set([TROOP_CLIPS.rest, TROOP_CLIPS.run, TROOP_CLIPS.walk]);
const FINAL_CLIP = TROOP_CLIPS.fall;
const CROSSFADE_SECONDS = 0.2;

const HEADGEARS = ["helmet", "hood"] as const;
export type Headgear = (typeof HEADGEARS)[number];
const DEFAULT_HEADGEAR: Headgear = "hood";

export interface ClipTroopTemplate {
  scene: Group;
  clips: readonly AnimationClip[];
  model: ClipTroopModel;
  paint?: string;
  dispose(): void;
}

const shareTroopModel = sharedByKey(loadTroopModel, (loading) => {
  void loading.then(
    ({ scene }) => disposeSceneTemplates([scene]),
    () => undefined,
  );
});

export const holdTroopModel = (model: ClipTroopModel) => shareTroopModel(qualityModelPath(model.file));

export async function loadClipTroopTemplate(
  model: ClipTroopModel,
  detail: "auto" | "portrait" = "auto",
): Promise<ClipTroopTemplate> {
  const share = detail === "portrait" ? shareTroopModel(modelPath(portraitOf(model).file)) : holdTroopModel(model);
  try {
    const { scene: shared, animations } = await share.asset;
    const scene = cloneSkinnedScene(shared) as Group;
    carryTroopColors(scene);
    const dispose = () => {
      releaseDrawnObject(scene);
      share.release();
    };
    return { scene, clips: animations, model, dispose };
  } catch (error) {
    share.release();
    throw error;
  }
}

export async function loadMapTroopTemplate(model: ClipTroopModel): Promise<ClipTroopTemplate> {
  const troop = await loadClipTroopTemplate(model);
  const litMaterials: Material[] = [];
  troop.scene.traverse((object) => {
    if (!(object instanceof Mesh) || !isTripoTroopNodeMaterial(object.material)) return;
    object.material = lightTroopMaterialForMap(object.material);
    litMaterials.push(object.material);
  });
  const dispose = () => {
    litMaterials.forEach((material) => material.dispose());
    troop.dispose();
  };
  return { ...troop, dispose };
}

async function loadTroopModel(path: string): Promise<Pick<GLTF, "scene" | "animations">> {
  const gltf = await gltfLoader.loadAsync(path);
  gltf.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.frustumCulled = false;
    object.material = dressAsMapModel(object.material);
  });
  return gltf;
}

export function carryTroopColors(troop: Object3D, cloth = new Color(0xffffff), armour = new Color(0xffffff)): void {
  troop.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.userData[OWNER_CLOTH_COLOR] = cloth;
    object.userData[ARMOUR_TINT] = armour;
  });
}

function dressAsMapModel(source: Material): Material {
  if (!(source instanceof MeshStandardMaterial) || source.transparent) return source;
  source.userData.ownershipCloth = true;
  const dressed = createTripoModelMaterial(source);
  source.dispose();
  return dressed;
}

export function castShadows(root: Object3D, enabled: boolean): void {
  root.traverse((object) => {
    if (object instanceof Mesh) object.castShadow = enabled;
  });
}

export class ClipTroopActor {
  readonly object: Group;
  readonly motion: FightMotion;
  readonly strikeClips: readonly string[];
  private readonly strikeLandsAt: Readonly<Record<string, number>> | undefined;
  private readonly mixer: AnimationMixer;
  private readonly actions: Map<string, AnimationAction>;
  private readonly headgear: Map<Headgear, Object3D>;
  private readonly shieldLogo: ShieldLogo | null;
  private readonly clothColor = new Color(0xffffff);
  private readonly armourTint = new Color(0xffffff);
  private playing: AnimationAction | null = null;
  private walksInFight = false;
  private fallen = false;
  private disposed = false;

  constructor(
    template: ClipTroopTemplate,
    private readonly onRest?: () => void,
  ) {
    this.object = cloneSkinnedScene(template.scene) as Group;
    this.object.scale.setScalar(template.model.worldScale);
    this.motion = new FightMotion(this.object);
    carryTroopColors(this.object, this.clothColor, this.armourTint);
    this.mixer = new AnimationMixer(this.object);
    this.actions = new Map(template.clips.map((clip) => [clip.name, createClipAction(this.mixer, clip)]));
    this.strikeLandsAt = template.model.strikeLandsAt;
    this.strikeClips = clipVariantsOf([...this.actions.keys()], TROOP_CLIPS.strike);
    this.headgear = findHeadgear(this.object);
    this.shieldLogo = findShieldLogo(this.object);
    this.mixer.addEventListener("finished", ({ action }) => this.returnToRest(action));
    this.wear(DEFAULT_HEADGEAR);
    this.play(RESTING_CLIP);
  }

  get isResting(): boolean {
    return this.playing === this.actions.get(RESTING_CLIP);
  }

  get isLocomoting(): boolean {
    return !this.walksInFight && this.isLooping;
  }

  private get isLooping(): boolean {
    return this.playing !== null && LOOPING_TROOP_CLIPS.has(this.playing.getClip().name);
  }

  get hasFallen(): boolean {
    return this.fallen;
  }

  get playingClip(): string | null {
    return this.playing?.getClip().name ?? null;
  }

  get fightTiming(): Omit<FighterTiming, "reach" | "walksUp"> {
    const clipOf = (name: string) => this.actions.get(name)?.getClip();
    const death = clipOf(FINAL_CLIP);
    return {
      strikes: this.strikeClips.map((name) => ({
        clip: name,
        blowAt: this.strikeLandsAt?.[name] ?? strikeHitTime(clipOf(name)!),
        seconds: clipOf(name)!.duration,
      })),
      hitSeconds: clipOf(TROOP_CLIPS.blowTaken)?.duration ?? 0,
      fallLiesAt: death ? fallLandsTime(death) : 0,
    };
  }

  playOnce(clip: string): void {
    const action = this.actions.get(clip);
    if (!action || LOOPING_TROOP_CLIPS.has(clip) || this.disposed) return;
    if (action === this.playing) action.reset().play();
    else this.play(clip);
  }

  play(clip: string): void {
    if (this.disposed) return;
    const next = this.actions.get(clip) ?? this.actions.get(RESTING_CLIP);
    if (!next || next === this.playing) return;
    next.timeScale = 1;
    next.reset().play();
    if (this.playing) this.playing.crossFadeTo(next, CROSSFADE_SECONDS, false);
    this.playing = next;
  }

  walkInFight(walk: WalkUp, go: typeof goToFoe): void {
    this.play(walk.clip);
    this.setPlaybackRate(walk.rate);
    this.walksInFight = true;
    go(this.motion, walk, () => this.standInFight());
  }

  standAtHome(): void {
    this.motion.standAtHome();
    this.standInFight();
  }

  leaveFight(): void {
    this.walksInFight = false;
    this.motion.leave();
  }

  setPlaybackRate(rate: number): void {
    if (this.playing) this.playing.timeScale = rate;
  }

  fall(from = 0): void {
    const death = this.actions.get(FINAL_CLIP);
    this.fallen = death === undefined;
    if (!death) return;
    this.play(FINAL_CLIP);
    death.time = from;
  }

  update(deltaSeconds: number): void {
    this.mixer.update(this.motion.update(deltaSeconds));
  }

  wear(headgear: Headgear): void {
    if (this.headgear.size < 2) return;
    this.headgear.forEach((piece, name) => {
      piece.visible = name === headgear;
    });
  }

  emblazon(artwork: CanvasImageSource | null): void {
    this.shieldLogo?.show(artwork);
  }

  dye(color: ColorRepresentation): void {
    this.clothColor.set(color);
  }

  tintArmour(color: ColorRepresentation): void {
    this.armourTint.set(color);
  }

  setCastShadow(enabled: boolean): void {
    castShadows(this.object, enabled);
  }

  dispose(): void {
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.object);
    this.shieldLogo?.dispose();
    this.object.removeFromParent();
    releaseDrawnObject(this.object);
  }

  private standInFight(): void {
    const stillWalks = this.walksInFight && this.isLooping;
    this.walksInFight = false;
    if (stillWalks) this.play(RESTING_CLIP);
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
  if (LOOPING_TROOP_CLIPS.has(clip.name)) return action.setLoop(LoopRepeat, Infinity);
  action.setLoop(LoopOnce, 1);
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
