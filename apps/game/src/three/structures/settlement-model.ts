import type { AspectId } from "@bibliothecadao/types";
import { withFlagCloth } from "./flag-cloth";
import { RealmLivingAura } from "./realm-living-aura";
import {
  BufferGeometry,
  InstancedBufferAttribute,
  Mesh,
  type CanvasTexture,
  type InstancedMesh,
  type MeshStandardMaterial,
} from "three";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  attribute,
  cos,
  float,
  hash,
  instanceIndex,
  normalLocal,
  positionLocal,
  select,
  sin,
  texture,
  uv,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import InstancedModel from "../managers/instanced-model";
import type { WeatherState } from "../managers/weather-manager";
import type { AnimationVisibilityContext } from "../types/animation";
import { MaterialPool } from "../utils/material-pool";
import { SettlementAnimation } from "./settlement-animation";
import {
  createVillageBannerAtlas,
  createRealmBannerAtlas,
  prepareRealmBannerAtlas,
  resolveRealmBannerRow,
  resolveVillageAspectRow,
  REALM_ATLAS_COLUMNS,
  REALM_ATLAS_ROWS,
  REALM_BANNER_TILE,
  SETTLEMENT_RELATIONSHIP_ORDER,
  VILLAGE_BANNER_ROWS,
  type SettlementRelationship,
} from "./settlement-appearance";

/** Shared gameplay presentation with independent heraldry on each settlement instance. */
export class SettlementModel extends InstancedModel {
  private readonly wonderAura?: RealmLivingAura;
  private readonly settlementAnimation: SettlementAnimation;
  private readonly bannerAtlas: CanvasTexture;
  private preparation?: Promise<void>;
  private readonly heraldry: InstancedBufferAttribute;
  private readonly clothGeometries: Array<{ mesh: Mesh; original: BufferGeometry }> = [];
  private wind = { windX: 0, windZ: 0 };
  private disposed = false;

  constructor(
    gltf: GLTF,
    capacity: number,
    readonly kind: "village" | "realm" = "village",
    readonly wonder = false,
    sourceAssetOwnership: "cache" | "consumer" = "consumer",
  ) {
    super(
      kind === "realm" ? withFlagCloth(gltf) : gltf,
      capacity,
      false,
      kind === "village" ? "Village" : "Realm",
      sourceAssetOwnership,
    );
    this.bannerAtlas = kind === "village" ? createVillageBannerAtlas() : createRealmBannerAtlas();
    const cloth = new Map<string, boolean>();
    gltf.scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const role = kind === "village" ? node.userData.relationshipCloth : node.userData.orderCloth;
      if (role) cloth.set(node.geometry.uuid, role === "banner");
    });
    const surfaces = this.instancedMeshes
      .filter((mesh) => cloth.has(mesh.geometry.uuid))
      .map((mesh) => ({ mesh, original: mesh.geometry, banner: cloth.get(mesh.geometry.uuid)! }));
    this.settlementAnimation = new SettlementAnimation(gltf.scene, this.instancedMeshes);
    this.heraldry = new InstancedBufferAttribute(
      new Float32Array(this.instancedMeshes[0].instanceMatrix.count).fill(
        kind === "village" ? SETTLEMENT_RELATIONSHIP_ORDER.indexOf("enemy") : resolveRealmBannerRow(undefined),
      ),
      1,
    );
    this.applyHeraldryMaterials(surfaces);
    if (wonder) {
      this.wonderAura = new RealmLivingAura(gltf.scene, this.instancedMeshes[0]);
      this.group.add(...this.wonderAura.allMeshes);
      this.registerBoundMeshes(...(this.wonderAura.allMeshes as InstancedMesh[]));
    }
  }

  private applyHeraldryMaterials(surfaces: Array<{ mesh: Mesh; original: BufferGeometry; banner: boolean }>): void {
    for (const { mesh, original, banner } of surfaces) {
      // Animated surfaces already own cloned geometry; static cloth needs the same isolation.
      if (mesh.geometry === original) {
        mesh.geometry = original.clone();
        this.clothGeometries.push({ mesh, original });
      }
      mesh.geometry.setAttribute("settlementHeraldry", this.heraldry);
      const previous = mesh.material as MeshStandardMaterial;
      mesh.material = this.createClothMaterial(previous, banner);
      if (MaterialPool.getInstance().isManagedMaterial(previous)) {
        MaterialPool.getInstance().releaseMaterial(previous);
      } else {
        previous.dispose();
      }
    }
  }

  private createClothMaterial(previous: MeshStandardMaterial, banner: boolean): MeshStandardNodeMaterial {
    const material = new FrostedStandardNodeMaterial();
    material.roughness = previous.roughness;
    material.metalness = previous.metalness;
    material.side = previous.side;
    if (previous instanceof MeshStandardNodeMaterial && previous.positionNode) {
      material.positionNode = previous.positionNode;
    }
    // Atlas indices must not interpolate: tiny rounding differences can cross an ownership row boundary.
    const row = varying(attribute<"float">("settlementHeraldry", "float")).setInterpolation("flat");
    const tileWidth = this.kind === "village" ? 256 : REALM_BANNER_TILE.width;
    const tileHeight = this.kind === "village" ? 512 : REALM_BANNER_TILE.height;
    const clothUv = banner
      ? uv()
          .mul(vec2((tileWidth - 1) / tileWidth, (tileHeight - 1) / tileHeight))
          .add(vec2(0.5 / tileWidth, 0.5 / tileHeight))
      : vec2(0.01, 0.99);
    const columns = this.kind === "village" ? 1 : REALM_ATLAS_COLUMNS;
    const rows = this.kind === "village" ? VILLAGE_BANNER_ROWS : REALM_ATLAS_ROWS;
    material.colorNode = texture(
      this.bannerAtlas,
      vec2(clothUv.x.add(row.mod(columns)).div(columns), clothUv.y.add(row.div(columns).floor()).div(rows)),
    ).rgb;
    if (banner && this.kind === "realm") {
      const drop = uv().y;
      const free = drop.mul(drop);
      const phase = hash(instanceIndex).mul(6.2831853);
      const primaryWave = sin(mapAnimationTime.mul(2.3).add(phase).sub(drop.mul(4.5)).add(positionLocal.x.mul(12.0)));
      const ripple = cos(mapAnimationTime.mul(3.8).add(phase.mul(1.7)).sub(drop.mul(7.2))).mul(0.24);
      const billow = primaryWave.add(ripple).mul(free).mul(0.022);
      const sideSway = sin(mapAnimationTime.mul(1.6).add(phase)).mul(free).mul(0.008);
      const displaced = positionLocal.add(normalLocal.mul(billow)).add(vec3(sideSway, float(0), float(0)));
      const active = positionLocal.dot(positionLocal).greaterThan(1e-6);
      material.positionNode = select(active, displaced, positionLocal);
    }
    return material;
  }

  prepare(): Promise<void> {
    if (this.kind === "village") return Promise.resolve();
    return (this.preparation ??= prepareRealmBannerAtlas(this.bannerAtlas));
  }

  setOrderAt(index: number, orderId: number | undefined, aspect?: AspectId | null): void {
    if (this.kind !== "realm") throw new Error("Only realms have order heraldry");
    this.heraldry.setX(index, resolveRealmBannerRow(orderId, aspect));
    this.heraldry.needsUpdate = true;
  }

  setRelationshipAt(index: number, relationship: SettlementRelationship): void {
    if (this.kind !== "village") throw new Error("Only non-realm settlements take relationship cloth");
    const group = SETTLEMENT_RELATIONSHIP_ORDER.indexOf(relationship);
    if (group < 0) throw new Error(`Unknown settlement relationship: ${relationship}`);
    this.heraldry.setX(index, group);
    this.heraldry.needsUpdate = true;
  }

  setAspectAt(index: number, aspect: AspectId): void {
    if (this.kind !== "village") throw new Error("Only non-realm standards take an Aspect tint directly");
    this.heraldry.setX(index, resolveVillageAspectRow(aspect));
    this.heraldry.needsUpdate = true;
  }

  setWonderEntityAt(index: number, entityId: string | number | bigint): void {
    this.wonderAura?.setEntityAt(index, entityId);
  }

  override setCount(count: number): void {
    super.setCount(count);
    this.wonderAura?.syncCount();
  }

  override setMatricesAndCount(matrices: InstancedBufferAttribute, count: number): void {
    super.setMatricesAndCount(matrices, count);
    this.wonderAura?.syncCount();
  }

  setWind(wind?: Pick<WeatherState, "windX" | "windZ">): void {
    this.wind.windX = wind?.windX ?? 0;
    this.wind.windZ = wind?.windZ ?? 0;
  }

  override updateAnimations(delta: number, visibility?: AnimationVisibilityContext): void {
    super.updateAnimations(delta, visibility);
    if (this.getCount() > 0) this.settlementAnimation.update(delta, this.wind);
  }

  override dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.wonderAura?.dispose();
    this.settlementAnimation.dispose();
    for (const { mesh, original } of this.clothGeometries) {
      mesh.geometry.dispose();
      mesh.geometry = original;
    }
    this.bannerAtlas.dispose();
    super.dispose();
  }
}
