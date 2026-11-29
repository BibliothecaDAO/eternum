import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";

import type { ProceduralArcherConfig } from "./archer/procedural-archer-config";
import type { ProceduralArcherUpperBodyPose } from "./archer/procedural-archer-pose";
import {
  ProceduralBowEquipment,
  type ProceduralBowEquipmentStats,
  type ProceduralBowPoseDiagnostics,
} from "./archer/procedural-bow-equipment";
import type { ProceduralCharacterConfig } from "./procedural-character-config";
import type { ProceduralCharacterSocketReader } from "./procedural-character-sockets";
import type { ProceduralMeleeConfig } from "./melee/procedural-melee-config";
import type { ProceduralMeleeUpperBodyPose } from "./melee/procedural-melee-pose";
import {
  ProceduralMeleeEquipment,
  type ProceduralMeleeEquipmentStats,
  type ProceduralMeleePoseDiagnostics,
} from "./melee/procedural-melee-equipment";
import type { ProceduralMeleeWeaponLibrary } from "./melee/procedural-melee-weapon-library";
import type { ProceduralUnitKind } from "./procedural-unit-config";
import { mergeStaticEquipmentGeometry } from "./merge-static-equipment-geometry";

const LOCAL_Z = new Vector3(0, 0, 1);
const ARBALEST_LEFT_GRIP = new Vector3(0.2, 0, 0);
const ARBALEST_RIGHT_GRIP = new Vector3(-0.2, 0, 0);

export interface ProceduralArbalestPoseDiagnostics {
  centerWorld: readonly [number, number, number];
  leftGripWorld: readonly [number, number, number];
  leftLimbWorld: readonly [number, number, number];
  rightGripWorld: readonly [number, number, number];
  rightLimbWorld: readonly [number, number, number];
  span: number;
  stockTipWorld: readonly [number, number, number];
}

/** Equipment facade shared by every production unit actor. */
export class ProceduralUnitEquipment {
  public readonly group = new Group();

  private readonly resources = acquireEquipmentResources();
  private readonly metalMaterial = new MeshStandardMaterial({ color: 0xaab2c1, metalness: 0.82, roughness: 0.28 });
  private readonly accentMaterial = new MeshStandardMaterial({ color: 0x315f86, metalness: 0.25, roughness: 0.58 });
  private readonly arbalest: Group;
  private readonly bow: ProceduralBowEquipment;
  private readonly melee: ProceduralMeleeEquipment;
  private readonly scratchColor = new Color();
  private readonly scratchWorldPosition = new Vector3();
  private readonly scratchSecondPosition = new Vector3();
  private readonly scratchWorldQuaternion = new Quaternion();
  private readonly scratchArbalestXAxis = new Vector3();
  private readonly scratchArbalestYAxis = new Vector3();
  private readonly scratchArbalestZAxis = new Vector3();
  private readonly scratchArbalestMatrix = new Matrix4();
  private readonly scratchArbalestCenter = new Vector3();
  private readonly scratchArbalestLeftGrip = new Vector3();
  private readonly scratchArbalestLeft = new Vector3();
  private readonly scratchArbalestRightGrip = new Vector3();
  private readonly scratchArbalestRight = new Vector3();
  private readonly scratchArbalestStockTip = new Vector3();

  public constructor(
    private readonly actorRoot: Group,
    private readonly sockets: ProceduralCharacterSocketReader,
    kind: ProceduralUnitKind,
    config: ProceduralCharacterConfig,
    meleeConfig: ProceduralMeleeConfig,
    meleeLibrary: ProceduralMeleeWeaponLibrary,
  ) {
    this.group.name = "procedural-unit-equipment";
    this.arbalest = createArbalest(
      this.resources,
      this.metalMaterial,
      this.accentMaterial,
      config.renderDetail === "crowd",
    );
    this.bow = new ProceduralBowEquipment(actorRoot, sockets);
    this.melee = new ProceduralMeleeEquipment(actorRoot, sockets, meleeLibrary);
    this.group.add(this.arbalest, this.bow.group);
    actorRoot.add(this.group);
    this.update(kind, config, meleeConfig);
  }

  public update(
    kind: ProceduralUnitKind,
    config: ProceduralCharacterConfig,
    meleeConfig: ProceduralMeleeConfig,
    meleePose?: ProceduralMeleeUpperBodyPose,
    archerConfig?: ProceduralArcherConfig,
    archerPose?: ProceduralArcherUpperBodyPose,
  ): void {
    this.arbalest.visible = kind === "arbalest";
    this.bow.setVisible(kind === "archer");
    this.melee.update(kind, meleeConfig, config, meleePose);
    this.scratchColor.set(config.primaryColor);
    this.accentMaterial.color.copy(this.scratchColor);
    this.metalMaterial.emissive.copy(this.scratchColor).multiplyScalar(config.runeGlow * 0.08);
    this.metalMaterial.wireframe = config.wireframe;
    this.accentMaterial.wireframe = config.wireframe;
    if (kind === "horse") return;

    if (kind === "arbalest") this.updateArbalestGrip();
    if (kind === "archer" && archerConfig && archerPose) this.bow.update(config, archerConfig, archerPose);
  }

  public writeArcherReleaseTransform(outPosition: Vector3, outDirection: Vector3): boolean {
    return this.bow.writeReleaseTransform(outPosition, outDirection);
  }

  public writeMeleeWeaponTipWorldPosition(outPosition: Vector3): boolean {
    return this.melee.writeWeaponTipWorldPosition(outPosition);
  }

  public getArcherStats(): ProceduralBowEquipmentStats {
    return this.bow.getStats();
  }

  public getArcherPoseDiagnostics(): ProceduralBowPoseDiagnostics {
    return this.bow.getPoseDiagnostics();
  }

  public getMeleeStats(): ProceduralMeleeEquipmentStats {
    return this.melee.getStats();
  }

  public getMeleePoseDiagnostics(): ProceduralMeleePoseDiagnostics | null {
    return this.melee.getPoseDiagnostics();
  }

  public getArbalestPoseDiagnostics(): ProceduralArbalestPoseDiagnostics | null {
    if (!this.arbalest.visible) return null;
    this.arbalest.updateWorldMatrix(true, true);
    this.arbalest.getWorldPosition(this.scratchArbalestCenter);
    this.arbalest.localToWorld(this.scratchArbalestLeftGrip.copy(ARBALEST_LEFT_GRIP));
    this.arbalest.localToWorld(this.scratchArbalestLeft.set(-0.36, 0, 0.2));
    this.arbalest.localToWorld(this.scratchArbalestRightGrip.copy(ARBALEST_RIGHT_GRIP));
    this.arbalest.localToWorld(this.scratchArbalestRight.set(0.36, 0, 0.2));
    this.arbalest.localToWorld(this.scratchArbalestStockTip.set(0, 0, 0.32));
    return {
      centerWorld: toTuple(this.scratchArbalestCenter),
      leftGripWorld: toTuple(this.scratchArbalestLeftGrip),
      leftLimbWorld: toTuple(this.scratchArbalestLeft),
      rightGripWorld: toTuple(this.scratchArbalestRightGrip),
      rightLimbWorld: toTuple(this.scratchArbalestRight),
      span: round(this.scratchArbalestLeft.distanceTo(this.scratchArbalestRight)),
      stockTipWorld: toTuple(this.scratchArbalestStockTip),
    };
  }

  public reset(): void {
    this.bow.reset();
  }

  public dispose(): void {
    this.metalMaterial.dispose();
    this.accentMaterial.dispose();
    this.bow.dispose();
    this.melee.dispose();
    this.group.clear();
    this.group.removeFromParent();
    releaseEquipmentResources();
  }

  private updateArbalestGrip(): void {
    if (
      !this.sockets.writeSocketWorldTransform("gripRight", this.scratchWorldPosition, this.scratchWorldQuaternion) ||
      !this.sockets.writeSocketWorldTransform("gripLeft", this.scratchSecondPosition, this.scratchWorldQuaternion)
    ) {
      return;
    }
    this.actorRoot.updateWorldMatrix(true, true);
    this.actorRoot.worldToLocal(this.scratchWorldPosition);
    this.actorRoot.worldToLocal(this.scratchSecondPosition);
    this.scratchArbalestXAxis.copy(this.scratchSecondPosition).sub(this.scratchWorldPosition).normalize();
    this.scratchArbalestZAxis
      .copy(LOCAL_Z)
      .addScaledVector(this.scratchArbalestXAxis, -LOCAL_Z.dot(this.scratchArbalestXAxis));
    if (this.scratchArbalestZAxis.lengthSq() < 1e-8) this.scratchArbalestZAxis.set(0, 0, 1);
    else this.scratchArbalestZAxis.normalize();
    this.scratchArbalestYAxis.crossVectors(this.scratchArbalestZAxis, this.scratchArbalestXAxis).normalize();
    this.scratchArbalestMatrix.makeBasis(
      this.scratchArbalestXAxis,
      this.scratchArbalestYAxis,
      this.scratchArbalestZAxis,
    );
    this.arbalest.position.copy(this.scratchWorldPosition).add(this.scratchSecondPosition).multiplyScalar(0.5);
    this.arbalest.quaternion.setFromRotationMatrix(this.scratchArbalestMatrix);
    const handSpan = this.scratchWorldPosition.distanceTo(this.scratchSecondPosition);
    const authoredGripSpan = ARBALEST_LEFT_GRIP.distanceTo(ARBALEST_RIGHT_GRIP);
    this.arbalest.scale.setScalar(Math.min(2, Math.max(0.8, handSpan / authoredGripSpan)));
  }
}

interface EquipmentResources {
  crossLimb: BoxGeometry;
  crowdArbalest: BufferGeometry;
  arbalestGrip: CylinderGeometry;
  stock: BoxGeometry;
}

let sharedResources: EquipmentResources | undefined;
let sharedReferenceCount = 0;

function acquireEquipmentResources(): EquipmentResources {
  sharedReferenceCount += 1;
  if (sharedResources) return sharedResources;
  const resources = {
    crossLimb: new BoxGeometry(0.72, 0.045, 0.055),
    arbalestGrip: new CylinderGeometry(0.018, 0.024, 0.14, 7),
    stock: new BoxGeometry(0.055, 0.72, 0.035),
  };
  sharedResources = {
    ...resources,
    crowdArbalest: mergeStaticEquipmentGeometry([
      {
        geometry: resources.stock,
        transform: new Matrix4().makeRotationX(Math.PI / 2).scale(new Vector3(0.8, 0.65, 1.25)),
      },
      { geometry: resources.crossLimb, transform: new Matrix4().makeTranslation(0, 0, 0.2) },
      {
        geometry: resources.arbalestGrip,
        transform: new Matrix4().makeTranslation(ARBALEST_LEFT_GRIP.x, ARBALEST_LEFT_GRIP.y, ARBALEST_LEFT_GRIP.z),
      },
      {
        geometry: resources.arbalestGrip,
        transform: new Matrix4().makeTranslation(ARBALEST_RIGHT_GRIP.x, ARBALEST_RIGHT_GRIP.y, ARBALEST_RIGHT_GRIP.z),
      },
    ]),
  };
  return sharedResources;
}

function releaseEquipmentResources(): void {
  sharedReferenceCount = Math.max(0, sharedReferenceCount - 1);
  if (sharedReferenceCount > 0 || !sharedResources) return;
  Object.values(sharedResources).forEach((geometry) => geometry.dispose());
  sharedResources = undefined;
}

function createArbalest(
  resources: EquipmentResources,
  metalMaterial: MeshStandardMaterial,
  accentMaterial: MeshStandardMaterial,
  crowdDetail: boolean,
): Group {
  const group = new Group();
  if (crowdDetail) {
    const arbalest = new Mesh(resources.crowdArbalest, accentMaterial);
    arbalest.castShadow = true;
    group.add(arbalest);
    return group;
  }
  const stock = new Mesh(resources.stock, accentMaterial);
  const limb = new Mesh(resources.crossLimb, metalMaterial);
  const leftGrip = new Mesh(resources.arbalestGrip, accentMaterial);
  const rightGrip = new Mesh(resources.arbalestGrip, accentMaterial);
  stock.scale.set(0.8, 0.65, 1.25);
  stock.rotation.x = Math.PI / 2;
  limb.position.z = 0.2;
  leftGrip.position.copy(ARBALEST_LEFT_GRIP);
  rightGrip.position.copy(ARBALEST_RIGHT_GRIP);
  stock.castShadow = true;
  limb.castShadow = true;
  leftGrip.castShadow = true;
  rightGrip.castShadow = true;
  group.add(stock, limb, leftGrip, rightGrip);
  return group;
}

function toTuple(vector: Readonly<Vector3>): readonly [number, number, number] {
  return [round(vector.x), round(vector.y), round(vector.z)];
}

function round(value: number): number {
  return Number(value.toFixed(4));
}
