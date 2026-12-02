import { beastOfModel } from "@bibliothecadao/types";
import { Box3, type Object3D, type PerspectiveCamera, type Scene, Vector3 } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { biomesLabLight, biomesLabTerrainRequest } from "@/lab/biomes/biomes-lab-catalog";
import {
  RESTING_MOTION_CLIP,
  motionGround,
  type MotionSettings,
  type MotionSubject,
} from "@/lab/motion/motion-catalog";
import { SIDE_HEX } from "@/tokens";
import { ClipTroopActor, LOOPING_TROOP_CLIPS, loadClipTroopTemplate } from "../characters/clip-troops/clip-troop-actor";
import { T1_CLIP_TROOP_MODELS } from "../characters/clip-troops/clip-troop-models";
import type { PipelineCompiler } from "../pipeline-compiler";
import { FRONTIER_BEASTS } from "../structures/frontier-beast";
import { RiggedBeastEffects } from "../structures/rigged-beast-effects";
import { RiggedBeastActor, disposeRiggedTemplate, isBeastMotionAction } from "../structures/rigged-beasts";
import type { ProceduralTerrain } from "../terrain/procedural-terrain";
import { terrainHexToWorld } from "../terrain/terrain-coordinates";
import { gltfLoader } from "../utils/gltf-loader";
import { mountLabWorld } from "./lab-world";

const REPLAY_PAUSE_SECONDS = 0.8;
const FRAME_FILL = 0.5;
const VIEW_DIRECTION = new Vector3(0.62, 0.34, 1).normalize();
const CLEARING_HEXES = 2;
const SUBJECT_HEX = { col: 0, row: 0 };
const SUBJECT_ENTITY = 1;

export interface MotionClip {
  name: string;
  seconds: number;
  loops: boolean;
}

interface MotionFigure {
  readonly root: Object3D;
  readonly clips: readonly MotionClip[];
  play(clip: string): void;
  update(delta: number): void;
  warm(compile: PipelineCompiler): Promise<void>;
  dispose(): void;
}

export interface MotionLabStatus {
  subject: string;
  clips: readonly MotionClip[];
  clip: string | null;
  plays: number;
  drawCalls: number;
  triangles: number;
}

export interface MotionLabHandle {
  update(settings: MotionSettings): Promise<void>;
  status(): MotionLabStatus;
  dispose(): void;
}

async function standTroop(subject: Extract<MotionSubject, { kind: "troop" }>, scene: Scene): Promise<MotionFigure> {
  const template = await loadClipTroopTemplate(T1_CLIP_TROOP_MODELS[subject.troop]);
  const actor = new ClipTroopActor(template);
  actor.dye(SIDE_HEX.own);
  actor.setCastShadow(true);
  return {
    root: actor.object,
    clips: template.clips.map((clip) => ({
      name: clip.name,
      seconds: clip.duration,
      loops: LOOPING_TROOP_CLIPS.has(clip.name),
    })),
    play: (clip) => (LOOPING_TROOP_CLIPS.has(clip) ? actor.play(clip) : actor.playOnce(clip)),
    update: (delta) => actor.update(delta),
    warm: (compile) => compile(actor.object, scene),
    dispose: () => {
      actor.dispose();
      template.dispose();
    },
  };
}

async function standBeast(
  subject: Extract<MotionSubject, { kind: "beast" }>,
  scene: Scene,
  effects: RiggedBeastEffects,
): Promise<MotionFigure> {
  const template: GLTF = await gltfLoader.loadAsync(FRONTIER_BEASTS[subject.species].path);
  const actor = new RiggedBeastActor(template, subject.species, { castShadow: true });
  actor.setPlacement(new Vector3(), 0, beastOfModel(subject.species).scale);
  return {
    root: actor.root,
    clips: template.animations.map((clip) => ({
      name: clip.name,
      seconds: clip.duration,
      loops: clip.name === RESTING_MOTION_CLIP,
    })),
    play: (clip) => {
      const action = clip.replace(/_\d+$/, "");
      if (!isBeastMotionAction(action)) throw new Error(`${subject.name} has a clip of no known action: ${clip}`);
      actor.playAction(action, { clip, forceRestart: true, returnToIdle: true });
    },
    update: (delta) => {
      actor.update(delta, effects, true);
      effects.update(delta);
    },
    warm: async (compile) => {
      await compile(actor.root, scene);
      await effects.compile(compile);
    },
    dispose: () => {
      effects.clear();
      actor.dispose();
      disposeRiggedTemplate(template.scene);
    },
  };
}

function frameFigure(figure: MotionFigure, camera: PerspectiveCamera, target: Vector3): void {
  figure.update(0);
  figure.root.updateWorldMatrix(true, true);
  const size = new Box3().setFromObject(figure.root, true).getSize(new Vector3());
  const height = Math.max(size.y, size.x * 0.6, size.z * 0.6);
  const distance = height / FRAME_FILL / (2 * Math.tan((camera.fov * Math.PI) / 360));
  target.set(figure.root.position.x, figure.root.position.y + size.y * 0.5, figure.root.position.z);
  camera.position.copy(target).addScaledVector(VIEW_DIRECTION, distance);
}

function standOnGround(figure: MotionFigure, ground: ProceduralTerrain): void {
  const { x, z } = terrainHexToWorld(SUBJECT_HEX.col, SUBJECT_HEX.row);
  figure.root.position.set(x, ground.sampleHeight(x, z), z);
}

function clearAroundSubject(ground: ProceduralTerrain): void {
  const { x, z } = terrainHexToWorld(SUBJECT_HEX.col, SUBJECT_HEX.row);
  ground.refreshPropOccupancy(
    (col, row) =>
      Math.abs(col - SUBJECT_HEX.col) <= CLEARING_HEXES && Math.abs(row - SUBJECT_HEX.row) <= CLEARING_HEXES,
  );
  ground.setMovementInteractions([
    {
      entityId: SUBJECT_ENTITY,
      isMoving: false,
      mode: "ground",
      worldX: x,
      worldY: ground.sampleHeight(x, z),
      worldZ: z,
      yaw: 0,
    },
  ]);
}

export async function mountMotionLab(
  container: HTMLElement,
  initial: MotionSettings,
  signal: AbortSignal,
): Promise<MotionLabHandle> {
  const world = await mountLabWorld(container, "motion-lab");
  const { scene, camera, controls, ground } = world;
  const effects = new RiggedBeastEffects(scene, camera);
  let settings = initial;
  let figure: MotionFigure | null = null;
  let shownSubject = "";
  let clip: string | null = null;
  let clipSeconds = 0;
  let plays = 0;
  let generation = 0;
  let disposed = false;

  const playClip = (name: string) => {
    if (!figure) return;
    const known =
      figure.clips.find((entry) => entry.name === name) ??
      figure.clips.find((entry) => entry.name === RESTING_MOTION_CLIP) ??
      figure.clips[0];
    clip = known.name;
    clipSeconds = 0;
    plays += 1;
    figure.play(known.name);
  };

  const step = (delta: number) => {
    if (!figure || !clip) return;
    figure.update(delta);
    clipSeconds += delta;
    const playing = figure.clips.find((entry) => entry.name === clip);
    if (playing && !playing.loops && clipSeconds >= playing.seconds + REPLAY_PAUSE_SECONDS) playClip(clip);
  };

  const replaceFigure = async (subject: MotionSubject, isCurrent: () => boolean) => {
    const next =
      subject.kind === "troop" ? await standTroop(subject, scene) : await standBeast(subject, scene, effects);
    if (!isCurrent()) return next.dispose();
    await next.warm(world.compile);
    if (!isCurrent()) return next.dispose();
    figure?.dispose();
    figure = next;
    standOnGround(next, ground.terrain);
    scene.add(next.root);
    shownSubject = subject.id;
    clip = null;
    plays = 0;
    frameFigure(next, camera, controls.target);
  };

  const update = async (next: MotionSettings) => {
    const token = ++generation;
    const isCurrent = () => token === generation && !disposed;
    settings = next;
    const regrounded = await ground.present(biomesLabTerrainRequest(motionGround(next.biome)), null, isCurrent);
    if (!isCurrent()) return;
    if (regrounded) clearAroundSubject(ground.terrain);
    if (next.subject.id !== shownSubject) await replaceFigure(next.subject, isCurrent);
    if (!isCurrent()) return;
    if (figure) standOnGround(figure, ground.terrain);
    if (next.clip !== clip) playClip(next.clip);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    generation++;
    figure?.dispose();
    effects.dispose();
    world.dispose();
  };

  try {
    signal.throwIfAborted();
    await update(initial);
    signal.throwIfAborted();
    world.run(step, () => biomesLabLight(motionGround(settings.biome)));
    return {
      update,
      status: () => ({
        subject: shownSubject,
        clips: figure?.clips ?? [],
        clip,
        plays,
        ...world.drawStats(),
      }),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
