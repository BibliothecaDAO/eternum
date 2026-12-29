import type { GroundContacts } from "../terrain/ground-contacts";
import { AnimationMixer, Box3, Camera, Group, InstancedBufferAttribute, Matrix4, Mesh, Sphere, Vector3 } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import InstancedModel from "../managers/instanced-model";
import type { AnimationVisibilityContext } from "../types/animation";
import { queueInstanceUpdate } from "../utils/instance-update-ranges";
import { placedModelPhase } from "../utils/placed-model-phase";
import { isGroundLight } from "./procgen-ground-light";
import { createSpirePortal, isPerSpireSurface, sortSpirePortals } from "./spire-portal";

interface SpirePlacement {
  matrix: Matrix4;
  phase: number;
  orbScale: number;
  portal: ReturnType<typeof createSpirePortal> | null;
}

function prepareSpire(gltf: GLTF) {
  const evaluator = gltf.scene.clone(true);
  const solids: Mesh[] = [];
  const portals: Mesh[] = [];
  evaluator.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    (isPerSpireSurface(node) ? portals : solids).push(node);
  });
  const flat = new Group();
  for (const source of solids) flat.add(new Mesh(source.geometry, source.material));
  const core = portals.find((mesh) => mesh.userData.trueSphereRadius > 0);
  if (!core) throw new Error("Spire asset is missing its spherical portal metadata");
  if (gltf.animations.length !== 1 || gltf.animations[0].duration <= 0)
    throw new Error("Spire asset requires its authored animation loop");
  return { evaluator, solids, portals, core, flat };
}

export class SpireModel extends InstancedModel {
  private readonly placements = new Map<number, SpirePlacement>();
  private readonly prepared: ReturnType<typeof prepareSpire>;
  private readonly clipMixer: AnimationMixer;
  private readonly composed = new Matrix4();
  private readonly orbContraction = new Matrix4();
  private readonly coreInverse = new Matrix4();
  private readonly orbSize = new Vector3();
  private readonly clipDuration: number;
  private readonly sweptBounds: Sphere[];
  private readonly activeAttr: InstancedBufferAttribute;
  private seconds = 0;
  private disposed = false;
  readonly labelHeight: number;

  constructor(
    gltf: GLTF,
    private readonly placementCapacity: number,
  ) {
    const prepared = prepareSpire(gltf);
    super({ scene: prepared.flat, animations: [] }, placementCapacity, false, "Spire", "consumer");
    this.prepared = prepared;
    this.clipMixer = new AnimationMixer(prepared.evaluator);
    this.clipMixer.clipAction(gltf.animations[0]).play();
    this.clipDuration = gltf.animations[0].duration;
    this.sweptBounds = this.measureSweptBounds();
    prepared.evaluator.updateMatrixWorld(true);
    this.labelHeight = new Box3().setFromObject(prepared.evaluator).max.y + 0.25;
    this.activeAttr = new InstancedBufferAttribute(new Float32Array(placementCapacity).fill(1), 1);
    this.group.name = "Spires";
    this.instancedMeshes.forEach((mesh, index) => {
      mesh.name = prepared.solids[index].name;
      mesh.userData.spirePart = prepared.solids[index].userData.spirePart;
      if (mesh.geometry.getAttribute("aSpireActive")) {
        mesh.geometry.setAttribute("aSpireActive", this.activeAttr);
      }
      mesh.frustumCulled = true;
    });
  }

  override drawContacts(contacts: GroundContacts): void {
    if (this.group.visible)
      for (const placement of this.placements.values()) contacts.base(placement.matrix, this.footprint);
  }

  override setMatrixAt(index: number, matrix: Matrix4): void {
    this.placeSpire(index, matrix, false);
  }

  placeSpire(index: number, matrix: Matrix4, dormant: boolean): void {
    if (index < 0 || index >= this.placementCapacity) return;
    if (matrix.determinant() === 0) {
      this.removePlacement(index);
      super.setMatrixAt(index, matrix);
      return;
    }
    let placement = this.placements.get(index);
    if (placement && (placement.portal === null) !== dormant) {
      this.removePlacement(index);
      placement = undefined;
    }
    if (!placement) {
      const portal = dormant ? null : createSpirePortal(this.prepared.portals);
      placement = { matrix: matrix.clone(), phase: 0, orbScale: 1, portal };
      this.placements.set(index, placement);
      if (portal) {
        portal.group.userData.spireSlot = index;
        this.group.add(portal.group);
      }
    }
    placement.matrix.copy(matrix);
    placement.phase = placedModelPhase(matrix.elements[12], matrix.elements[14]);
    this.activeAttr.setX(index, dormant ? 0 : 1);
    this.activeAttr.needsUpdate = true;
    if (placement.portal) {
      placement.portal.group.matrixAutoUpdate = false;
      placement.portal.group.matrix.copy(matrix);
      placement.portal.group.matrixWorldNeedsUpdate = true;
    }
    this.writePose(index, placement);
  }

  override removeInstance(index: number): void {
    this.setMatrixAt(index, new Matrix4().makeScale(0, 0, 0));
    this.needsUpdate();
  }

  /** The orb contracts about its authored centre; the spire and its terrain stay in place. */
  setOrbScale(index: number, scale: number): void {
    if (!Number.isFinite(scale) || scale <= 0) throw new Error("Spire orb scale must be positive");
    const placement = this.placements.get(index);
    if (!placement) return;
    if (placement.orbScale === scale) return;
    placement.orbScale = scale;
    this.writePose(index, placement);
  }

  get orbGeometry() {
    return this.prepared.core.geometry;
  }

  /** Authored orb frame before contraction, for effects emitted from its centre. */
  getOrbTransform(index: number, target: Matrix4): boolean {
    const placement = this.placements.get(index);
    if (!placement) return false;
    this.group.updateWorldMatrix(true, false);
    target.copy(this.group.matrixWorld).multiply(placement.matrix).multiply(this.prepared.core.matrixWorld);
    return true;
  }

  override setCount(count: number): void {
    const resolved = Math.max(0, Math.min(count, this.placementCapacity));
    for (const index of [...this.placements.keys()]) if (index >= resolved) this.removePlacement(index);
    super.setCount(resolved);
  }

  override updateAnimations(delta: number, context?: AnimationVisibilityContext & { camera?: Camera }): void {
    this.seconds += Number.isFinite(delta) ? Math.max(0, delta) : 0;
    if (!this.getCount() || !this.group.visible) return;
    const portals: Group[] = [];
    for (const [index, placement] of this.placements) {
      if (!placement.portal) continue;
      this.writePose(index, placement);
      portals.push(placement.portal.group);
    }
    if (context?.camera) sortSpirePortals(portals, context.camera);
  }

  override dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clipMixer.stopAllAction();
    this.clipMixer.uncacheRoot(this.prepared.evaluator);
    for (const index of [...this.placements.keys()]) this.removePlacement(index);
    const geometries = new Set(this.prepared.portals.map((mesh) => mesh.geometry));
    for (const geometry of geometries) geometry.dispose();
    const materials = new Set(
      this.prepared.portals.flatMap((mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material])),
    );
    for (const material of materials) material.dispose();
    this.placements.clear();
    super.dispose();
  }

  override needsUpdate(): void {
    super.needsUpdate();
    if (!this.sweptBounds) return;
    const transformed = new Sphere();
    this.instancedMeshes.forEach((mesh, part) => {
      const bounds = new Sphere().makeEmpty();
      for (const placement of this.placements.values())
        bounds.union(transformed.copy(this.sweptBounds[part]).applyMatrix4(placement.matrix));
      mesh.boundingSphere = bounds;
    });
  }

  private measureSweptBounds(): Sphere[] {
    const boxes = this.prepared.solids.map(() => new Box3());
    const transformed = new Box3();
    // Include every authored 30 Hz sample, then a small interpolation margin for compressed clips.
    const samples = Math.ceil(this.clipDuration * 30);
    for (const mesh of this.prepared.solids) mesh.geometry.computeBoundingBox();
    for (let sample = 0; sample <= samples; sample++) {
      this.clipMixer.setTime((sample / samples) * this.clipDuration);
      this.prepared.evaluator.updateMatrixWorld(true);
      this.prepared.solids.forEach((mesh, index) => {
        boxes[index].union(transformed.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
      });
    }
    this.clipMixer.setTime(0);
    this.prepared.evaluator.updateMatrixWorld(true);
    return boxes.map((box) => box.expandByScalar(0.01).getBoundingSphere(new Sphere()));
  }

  private removePlacement(index: number): void {
    const removed = this.placements.get(index);
    if (removed?.portal) this.group.remove(removed.portal.group);
    this.placements.delete(index);
  }

  private writePose(index: number, placement: SpirePlacement): void {
    // Each placement keeps a stable phase without changing the authored eight-second speed or hidden wisp resets.
    this.clipMixer.setTime(placement.portal ? this.seconds + placement.phase * this.clipDuration : 0);
    this.prepared.evaluator.updateMatrixWorld(true);
    this.instancedMeshes.forEach((mesh, part) => {
      this.composed.multiplyMatrices(placement.matrix, this.prepared.solids[part].matrixWorld);
      mesh.setMatrixAt(index, this.composed);
      queueInstanceUpdate(mesh.instanceMatrix, index, 1);
    });
    if (!placement.portal) return;
    const contracting = placement.orbScale !== 1;
    if (contracting)
      this.orbContraction
        .copy(this.prepared.core.matrixWorld)
        .scale(this.orbSize.setScalar(placement.orbScale))
        .multiply(this.coreInverse.copy(this.prepared.core.matrixWorld).invert());
    placement.portal.surfaces.forEach((mesh, part) => {
      mesh.matrix.copy(this.prepared.portals[part].matrixWorld);
      if (contracting && !isGroundLight(mesh)) mesh.matrix.premultiply(this.orbContraction);
      mesh.matrixWorldNeedsUpdate = true;
    });
  }
}
