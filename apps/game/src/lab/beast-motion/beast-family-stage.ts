import { DEEP_BEASTS, beastsOfFamily, type BeastFamily, type BeastIdle } from "@bibliothecadao/types";
import {
  BufferGeometry,
  Group,
  InstancedBufferAttribute,
  Line,
  LineBasicMaterial,
  Matrix4,
  Quaternion,
  Vector3,
  type Camera,
  type Scene,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { float, positionLocal } from "three/tsl";
import { FrostedStandardNodeMaterial } from "@/three/effects/game-map-material-library";
import { mapAnimationTime } from "@/three/effects/endgame/state";
import {
  createBeastMotionController,
  createBeastMotionNode,
  encodeBeastIdle,
  type BeastMotionAction,
  type BeastMotionController,
} from "@/three/structures/beast-motion";
import {
  FRONTIER_BEASTS,
  isRiggedBeastSpecies,
  type FrontierSpecies,
  type StaticBeastSpecies,
} from "@/three/structures/frontier-beast";
import { FrontierModel, type BeastLayer } from "@/three/structures/frontier-model";
import { RiggedBeastEffects } from "@/three/structures/rigged-beast-effects";
import { RiggedBeastActor, disposeRiggedTemplate } from "@/three/structures/rigged-beasts";
import { terrainHexCorners } from "@/three/terrain/terrain-coordinates";
import { gltfLoader } from "@/three/utils/gltf-loader";

export type BeastFamilyShowcaseId = BeastFamily | "deep";

export const BEAST_FAMILY_LABELS = {
  herd: "Herd",
  band: "Band",
  camp: "Camp",
  rift: "Rift",
  ruin: "Ruin",
  deep: "Deep",
} as const satisfies Record<BeastFamilyShowcaseId, string>;

export const BEAST_FAMILY_SHOWCASE_IDS = Object.keys(BEAST_FAMILY_LABELS) as BeastFamilyShowcaseId[];

interface FamilyMember {
  readonly name: string;
  readonly species: FrontierSpecies;
  readonly layer: BeastLayer;
  readonly scale: number;
  readonly idle: BeastIdle;
}

type MountedFamilyBeast =
  | {
      readonly kind: "static";
      readonly member: FamilyMember;
      readonly model: FrontierModel;
      readonly controller: BeastMotionController;
      readonly position: Vector3;
    }
  | {
      readonly kind: "rigged";
      readonly member: FamilyMember;
      readonly actor: RiggedBeastActor;
      readonly template: GLTF;
      readonly position: Vector3;
    };

export interface FamilyBeastLabelAnchor {
  readonly name: string;
  readonly position: Vector3;
}

const MATRIX_TMP = new Matrix4();
const QUAT_TMP = new Quaternion();
const POS_TMP = new Vector3();
const SCALE_TMP = new Vector3();

export function resolveFamilyMembers(family: BeastFamilyShowcaseId): FamilyMember[] {
  if (family === "deep") {
    return Object.values(DEEP_BEASTS).map((row) => ({
      name: row.name,
      species: row.model,
      layer: 3,
      scale: row.scale,
      idle: row.idle,
    }));
  }
  return beastsOfFamily(family).map((row) => ({
    name: row.name,
    species: row.model,
    layer: row.layer,
    scale: row.scale,
    idle: row.idle,
  }));
}

function createHexOutline(centerX: number, centerZ: number, groundY: number): Line {
  const corners = terrainHexCorners(centerX, centerZ);
  const points = corners.map(({ x, z }) => new Vector3(x, groundY + 0.015, z));
  points.push(points[0].clone());
  const geometry = new BufferGeometry().setFromPoints(points);
  const material = new LineBasicMaterial({ color: 0xf4dca8, transparent: true, opacity: 0.48 });
  const line = new Line(geometry, material);
  line.renderOrder = 6;
  return line;
}

export class BeastFamilyStage {
  public readonly group = new Group();
  private readonly mounted: MountedFamilyBeast[] = [];
  private readonly outlines: Line[] = [];
  private readonly effects: RiggedBeastEffects;
  private activeFamily: BeastFamilyShowcaseId | null = null;
  private generation = 0;

  constructor(scene: Scene, camera: Camera) {
    this.effects = new RiggedBeastEffects(scene, camera);
  }

  public async loadFamily(
    family: BeastFamilyShowcaseId,
    sampleGroundY: (x: number, z: number) => number,
  ): Promise<void> {
    const token = ++this.generation;
    const members = resolveFamilyMembers(family);
    const gltfs = await Promise.all(
      members.map((member) => gltfLoader.loadAsync(FRONTIER_BEASTS[member.species].path)),
    );
    if (token !== this.generation) {
      members.forEach((member, index) => {
        if (isRiggedBeastSpecies(member.species)) disposeRiggedTemplate(gltfs[index].scene);
      });
      return;
    }

    this.clear();
    this.activeFamily = family;
    const spacing = members.length >= 4 ? 2.05 : 2.25;
    const halfSpan = ((members.length - 1) * spacing) / 2;

    members.forEach((member, index) => {
      const x = index * spacing - halfSpan;
      const z = 0;
      const groundY = sampleGroundY(x, z);
      const position = new Vector3(x, groundY, z);

      if (isRiggedBeastSpecies(member.species)) {
        const template = gltfs[index];
        const actor = new RiggedBeastActor(template, member.species, { castShadow: true });
        actor.setPlacement(position, 0, member.scale, member.layer);
        this.group.add(actor.root);
        this.mounted.push({ kind: "rigged", member, actor, template, position });
      } else {
        const staticSpecies = member.species as StaticBeastSpecies;
        const model = new FrontierModel(gltfs[index], 2, staticSpecies);
        const controller = createBeastMotionController(staticSpecies, 2);
        const [idleMotion, idleSpeed, idleHeight] = encodeBeastIdle(member.idle);
        const idleAttr = new InstancedBufferAttribute(
          new Float32Array([idleMotion, idleSpeed, idleHeight, idleMotion, idleSpeed, idleHeight]),
          3,
        );
        const displacement = createBeastMotionNode(staticSpecies, float(mapAnimationTime));
        for (const mesh of model.instancedMeshes) {
          mesh.geometry.setAttribute("beastIdle", idleAttr);
          mesh.geometry.setAttribute("beastMotion", controller.attribute);
          if (mesh.material instanceof FrostedStandardNodeMaterial) {
            mesh.material.positionNode = positionLocal.add(displacement);
          }
        }
        POS_TMP.set(x, groundY, z);
        QUAT_TMP.identity();
        SCALE_TMP.setScalar(member.scale);
        MATRIX_TMP.compose(POS_TMP, QUAT_TMP, SCALE_TMP);
        model.setMatrixAt(0, MATRIX_TMP);
        controller.setPlacementAt(0, MATRIX_TMP);
        model.setLayerAt(0, member.layer);
        model.setCount(1);
        model.needsUpdate();
        this.group.add(model.group);
        this.mounted.push({ kind: "static", member, model, controller, position });
      }

      const outline = createHexOutline(x, z, groundY);
      this.group.add(outline);
      this.outlines.push(outline);
    });
  }

  public getFamily(): BeastFamilyShowcaseId | null {
    return this.activeFamily;
  }

  public triggerAction(action: BeastMotionAction): void {
    for (const entry of this.mounted) {
      if (entry.kind === "rigged") entry.actor.playAction(action);
      else entry.controller.playActionAt(0, action, mapAnimationTime.value);
    }
  }

  public update(deltaSeconds: number): void {
    let hasRigged = false;
    for (const entry of this.mounted) {
      if (entry.kind === "rigged") {
        hasRigged = true;
        entry.actor.update(deltaSeconds, this.effects, true);
      } else {
        entry.controller.update(mapAnimationTime.value, [0]);
      }
    }
    if (hasRigged) this.effects.update(deltaSeconds);
  }

  public getLabelAnchors(): FamilyBeastLabelAnchor[] {
    return this.mounted.map((entry) => ({
      name: entry.member.name,
      position: new Vector3(entry.position.x, entry.position.y + 1.45, entry.position.z),
    }));
  }

  public getMemberCount(): number {
    return this.mounted.length;
  }

  public clear(): void {
    this.effects.clear();
    while (this.mounted.length > 0) {
      const entry = this.mounted.pop()!;
      if (entry.kind === "rigged") {
        entry.actor.dispose();
        disposeRiggedTemplate(entry.template.scene);
      } else {
        this.group.remove(entry.model.group);
        entry.model.dispose();
      }
    }
    while (this.outlines.length > 0) {
      const line = this.outlines.pop()!;
      line.geometry.dispose();
      (line.material as LineBasicMaterial).dispose();
      this.group.remove(line);
    }
  }

  public dispose(): void {
    this.generation++;
    this.clear();
    this.effects.dispose();
    this.group.removeFromParent();
  }
}
