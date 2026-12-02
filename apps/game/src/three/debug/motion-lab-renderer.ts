import { beastOfModel } from "@bibliothecadao/types";
import { Box3, type Object3D, type PerspectiveCamera, type Scene, Vector3 } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { biomesLabLight, biomesLabTerrainRequest } from "@/lab/biomes/biomes-lab-catalog";
import {
  RESTING_MOTION_CLIP,
  fightKey,
  motionGround,
  type FightSettings,
  type MotionSettings,
  type MotionSubject,
} from "@/lab/motion/motion-catalog";
import { SIDE_HEX, type Side } from "@/tokens";
import { ClipTroopActor, LOOPING_TROOP_CLIPS, loadClipTroopTemplate } from "../characters/clip-troops/clip-troop-actor";
import { T1_CLIP_TROOP_MODELS } from "../characters/clip-troops/clip-troop-models";
import { FightPlayer, fightOutcome, type Fighter, type FightPlan, type Reach } from "../combat/fight-choreography";
import { clipTroopFighter, riggedBeastFighter, troopReach } from "../combat/fighters";
import type { PipelineCompiler } from "../pipeline-compiler";
import { FRONTIER_BEASTS } from "../structures/frontier-beast";
import { RiggedBeastEffects } from "../structures/rigged-beast-effects";
import { RiggedBeastActor, disposeRiggedTemplate, isBeastMotionAction } from "../structures/rigged-beasts";
import type { ProceduralTerrain } from "../terrain/procedural-terrain";
import { terrainHexToWorld } from "../terrain/terrain-coordinates";
import { gltfLoader } from "../utils/gltf-loader";
import { worldYawBetween } from "../utils/unit-facing";
import { mountLabWorld } from "./lab-world";

const REPLAY_PAUSE_SECONDS = 0.8;
const FRAME_FILL = 0.5;
const VIEW_DIRECTION = new Vector3(0.62, 0.34, 1).normalize();
const CLEARING_HEXES = 2;
const SUBJECT_HEX = { col: 0, row: 0 };
const DEFENDER_HEX = { col: 1, row: 0 };
const SUBJECT_ENTITY = 1;
const DEFENDER_ENTITY = 2;
const FIGHT_REPLAY_PAUSE_SECONDS = 1.2;

export interface MotionClip {
  name: string;
  seconds: number;
  loops: boolean;
}

interface MotionFigure {
  readonly root: Object3D;
  readonly clips: readonly MotionClip[];
  readonly lookReach: Reach;
  place(position: Vector3, foe: Vector3 | null): void;
  fighter(foe: Vector3, reach: Reach): Fighter;
  play(clip: string): void;
  update(delta: number): void;
  warm(compile: PipelineCompiler): Promise<void>;
  dispose(): void;
}

interface MotionLabFightStatus {
  key: string;
  plays: number;
  seconds: number;
  plan: FightPlan;
}

export interface MotionLabStatus {
  fight: MotionLabFightStatus | null;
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

async function standTroop(
  subject: Extract<MotionSubject, { kind: "troop" }>,
  scene: Scene,
  side: Side,
): Promise<MotionFigure> {
  const template = await loadClipTroopTemplate(T1_CLIP_TROOP_MODELS[subject.troop]);
  const actor = new ClipTroopActor(template);
  actor.dye(SIDE_HEX[side]);
  actor.setCastShadow(true);
  return {
    root: actor.object,
    lookReach: troopReach(subject.troop),
    place: (position, foe) => {
      actor.object.position.copy(position);
      actor.object.rotation.set(0, foe ? worldYawBetween(position, foe, 0) : 0, 0);
    },
    fighter: (foe) => clipTroopFighter(actor, subject.troop, foe),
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
  const scale = beastOfModel(subject.species).scale;
  actor.setPlacement(new Vector3(), 0, scale);
  return {
    root: actor.root,
    lookReach: actor.reachByLook,
    place: (position, foe) => actor.setPlacement(position, foe ? worldYawBetween(position, foe, 0) : 0, scale),
    fighter: (foe, reach) => riggedBeastFighter(actor, reach, foe),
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

function frameFigures(figures: readonly MotionFigure[], camera: PerspectiveCamera, target: Vector3): void {
  const bounds = new Box3();
  for (const figure of figures) {
    figure.update(0);
    figure.root.updateWorldMatrix(true, true);
    bounds.expandByObject(figure.root, true);
  }
  const size = bounds.getSize(new Vector3());
  const height = Math.max(size.y, size.x * 0.6, size.z * 0.6);
  const distance = height / FRAME_FILL / (2 * Math.tan((camera.fov * Math.PI) / 360));
  bounds.getCenter(target);
  camera.position.copy(target).addScaledVector(VIEW_DIRECTION, distance);
}

function groundAt(hex: { col: number; row: number }, ground: ProceduralTerrain): Vector3 {
  const { x, z } = terrainHexToWorld(hex.col, hex.row);
  return new Vector3(x, ground.sampleHeight(x, z), z);
}

function clearAroundSubject(ground: ProceduralTerrain): void {
  ground.refreshPropOccupancy(
    (col, row) =>
      Math.abs(col - SUBJECT_HEX.col) <= CLEARING_HEXES + 1 && Math.abs(row - SUBJECT_HEX.row) <= CLEARING_HEXES,
  );
  const stands = [
    { entityId: SUBJECT_ENTITY, hex: SUBJECT_HEX },
    { entityId: DEFENDER_ENTITY, hex: DEFENDER_HEX },
  ];
  ground.setMovementInteractions(
    stands.map(({ entityId, hex }) => {
      const at = groundAt(hex, ground);
      return { entityId, isMoving: false, mode: "ground", worldX: at.x, worldY: at.y, worldZ: at.z, yaw: 0 };
    }),
  );
}

const standFigure = (
  subject: MotionSubject,
  scene: Scene,
  effects: RiggedBeastEffects,
  side: Side = "own",
): Promise<MotionFigure> =>
  subject.kind === "troop" ? standTroop(subject, scene, side) : standBeast(subject, scene, effects);

function defenderReach(fight: FightSettings, defender: MotionFigure): Reach {
  if (fight.defender.kind === "troop") return defender.lookReach;
  return fight.beastReach === "look" ? defender.lookReach : troopReach(fight.guard);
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
  let opponent: MotionFigure | null = null;
  let shownCast = "";
  let fight: { key: string; settings: FightSettings; player: FightPlayer; plays: number } | null = null;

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

  const startFight = (next: FightSettings, playsBefore: number) => {
    if (!figure || !opponent) return;
    const [attackerAt, defenderAt] = [groundAt(SUBJECT_HEX, ground.terrain), groundAt(DEFENDER_HEX, ground.terrain)];
    figure.place(attackerAt, defenderAt);
    opponent.place(defenderAt, attackerAt);
    figure.play(RESTING_MOTION_CLIP);
    opponent.play(RESTING_MOTION_CLIP);
    const fighters = {
      attacker: figure.fighter(defenderAt, figure.lookReach),
      defender: opponent.fighter(attackerAt, defenderReach(next, opponent)),
    };
    const player = new FightPlayer(fighters, fightOutcome(next.preset.attacker, next.preset.defender));
    fight = { key: fightKey(next), settings: next, player, plays: playsBefore + 1 };
  };

  const stepFight = (delta: number) => {
    if (!figure || !opponent || !fight) return;
    fight.player.update(delta);
    figure.update(delta);
    opponent.update(delta);
    if (fight.player.seconds >= fight.player.plan.endsAt + FIGHT_REPLAY_PAUSE_SECONDS) {
      startFight(fight.settings, fight.plays);
    }
  };

  const step = (delta: number) => {
    if (fight) return stepFight(delta);
    if (!figure || !clip) return;
    figure.update(delta);
    clipSeconds += delta;
    const playing = figure.clips.find((entry) => entry.name === clip);
    if (playing && !playing.loops && clipSeconds >= playing.seconds + REPLAY_PAUSE_SECONDS) playClip(clip);
  };

  const replaceFigure = async (subject: MotionSubject, isCurrent: () => boolean) => {
    const next = await standFigure(subject, scene, effects);
    if (!isCurrent()) return next.dispose();
    await next.warm(world.compile);
    if (!isCurrent()) return next.dispose();
    figure?.dispose();
    opponent?.dispose();
    opponent = null;
    fight = null;
    shownCast = "";
    figure = next;
    next.place(groundAt(SUBJECT_HEX, ground.terrain), null);
    scene.add(next.root);
    shownSubject = subject.id;
    clip = null;
    plays = 0;
    frameFigures([next], camera, controls.target);
  };

  const replaceCast = async (next: FightSettings, isCurrent: () => boolean) => {
    const cast = await Promise.all([
      standFigure(next.attacker, scene, effects),
      standFigure(next.defender, scene, effects, "enemy"),
    ]);
    for (const member of cast) if (isCurrent()) await member.warm(world.compile);
    if (!isCurrent()) return cast.forEach((member) => member.dispose());
    figure?.dispose();
    opponent?.dispose();
    [figure, opponent] = cast;
    for (const member of cast) scene.add(member.root);
    shownSubject = "";
    shownCast = `${next.attacker.id}/${next.defender.id}`;
    fight = null;
    startFight(next, 0);
    frameFigures(cast, camera, controls.target);
  };

  const showFight = async (next: FightSettings, isCurrent: () => boolean) => {
    if (`${next.attacker.id}/${next.defender.id}` !== shownCast) return replaceCast(next, isCurrent);
    if (fight?.key !== fightKey(next)) startFight(next, 0);
  };

  const update = async (next: MotionSettings) => {
    const token = ++generation;
    const isCurrent = () => token === generation && !disposed;
    settings = next;
    const regrounded = await ground.present(biomesLabTerrainRequest(motionGround(next.biome)), null, isCurrent);
    if (!isCurrent()) return;
    if (regrounded) clearAroundSubject(ground.terrain);
    if (next.fight) return showFight(next.fight, isCurrent);
    if (next.subject.id !== shownSubject) await replaceFigure(next.subject, isCurrent);
    if (!isCurrent()) return;
    if (figure) figure.place(groundAt(SUBJECT_HEX, ground.terrain), null);
    if (next.clip !== clip) playClip(next.clip);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    generation++;
    figure?.dispose();
    opponent?.dispose();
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
        fight: fight && {
          key: fight.key,
          plays: fight.plays,
          seconds: fight.player.seconds,
          plan: fight.player.plan,
        },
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
