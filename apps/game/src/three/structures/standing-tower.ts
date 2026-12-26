import { Box3, BufferGeometry, Color, Float32BufferAttribute, type InstancedMesh, Matrix4, Mesh, Sphere } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, Fn, normalLocal, positionLocal, transformNormal, uniformArray, vec4 } from "three/tsl";
import type { Node } from "three/webgpu";

import type { HyperstructureConstruction } from "./hyperstructure-design";
import type { HyperstructureKit } from "./hyperstructure-kit";
import { HyperstructureModel } from "./hyperstructure-model";
import { createProcgenMasonryMaterial, isProcgenMasonryMaterial } from "./procgen-masonry-material";

interface TowerStand {
  entityId: number;
  matrix: Matrix4;
}

const placeOf = ({ instanceMatrix }: InstancedMesh, place = new Matrix4()): Matrix4 =>
  place.fromArray(instanceMatrix.array, 0);
const isStanding = (place: Matrix4): boolean => place.determinant() !== 0;

export class StandingTower extends HyperstructureModel {
  private readonly stones: readonly InstancedMesh[];
  private readonly places: Matrix4[];
  private readonly lastIndexOf: readonly number[];
  private readonly joined: Mesh;

  constructor(kit: HyperstructureKit, { entityId, matrix }: TowerStand) {
    super(1, kit);
    this.setCount(1);
    this.setMatrixAt(0, matrix);
    super.setConstructionAt(0, { entityId, progress: 100, completed: true });
    const masonry = this.instancedMeshes.filter(({ material }) => isProcgenMasonryMaterial([material].flat()[0]));
    this.stones = masonry.filter((stone) => isStanding(placeOf(stone)));
    this.places = this.stones.map((stone) => placeOf(stone));
    const pieces = this.stones.map(pieceOf);
    this.lastIndexOf = pieces.map((_, at) => pieces.slice(0, at + 1).reduce((sum, { index }) => sum + index!.count, 0));
    this.joined = joinedMesh(pieces, this.stones, this.places);
    pieces.forEach((piece) => piece.dispose());
    this.group.remove(...masonry);
    this.group.add(this.joined);
    this.setCount(0);
    this.setCount(1);
    this.setMatrixAt(0, matrix);
    this.followStones();
  }

  override setConstructionAt(index: number, construction: HyperstructureConstruction, fromFoundation = false): void {
    super.setConstructionAt(index, construction, fromFoundation);
    this.followStones();
  }

  override updateAnimations(delta: number): void {
    super.updateAnimations(delta);
    this.followStones();
  }

  override dispose(): void {
    this.joined.geometry.dispose();
    [this.joined.material].flat().forEach((material) => material.dispose());
    super.dispose();
  }

  private followStones(): void {
    this.stones.forEach((stone, at) => placeOf(stone, this.places[at]));
    this.joined.geometry.setDrawRange(0, this.lastIndexOf[this.places.findLastIndex(isStanding)] ?? 0);
  }
}

function joinedMesh(pieces: BufferGeometry[], stones: readonly InstancedMesh[], places: Matrix4[]): Mesh {
  const geometry = mergeGeometries(pieces);
  geometry.boundingBox = boxAround(stones);
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
  const mesh = new Mesh(geometry, materialStoodIn(places));
  mesh.name = "tower stones";
  mesh.castShadow = stones[0]!.castShadow;
  mesh.receiveShadow = stones[0]!.receiveShadow;
  return mesh;
}

function materialStoodIn(places: Matrix4[]) {
  const material = createProcgenMasonryMaterial();
  const place = uniformArray(places, "mat4").element(
    attribute<"float">("stone", "float").toInt(),
  ) as unknown as Node<"mat4">;
  material.positionNode = Fn(() => {
    normalLocal.assign(transformNormal(normalLocal, place));
    return place.mul(vec4(positionLocal, 1)).xyz;
  })();
  const key = `${material.customProgramCacheKey()}|stones|${material.uuid}`;
  material.customProgramCacheKey = () => key;
  return material;
}

function boxAround(stones: readonly InstancedMesh[]): Box3 {
  const box = new Box3();
  for (const stone of stones) {
    stone.geometry.computeBoundingBox();
    box.union(stone.geometry.boundingBox!.clone().applyMatrix4(placeOf(stone)));
  }
  return box;
}

function pieceOf(stone: InstancedMesh, at: number): BufferGeometry {
  const { geometry } = stone;
  const { count } = geometry.getAttribute("position");
  const tint = new Color();
  stone.getColorAt(0, tint);
  const piece = new BufferGeometry();
  for (const name of ["position", "normal"]) piece.setAttribute(name, geometry.getAttribute(name).clone());
  const painted = geometry.getAttribute("color");
  const colours = Float32Array.from(
    { length: count * 3 },
    (_, part) => painted.getComponent(Math.floor(part / 3), part % 3) * tint.toArray()[part % 3]!,
  );
  piece.setAttribute("color", new Float32BufferAttribute(colours, 3));
  piece.setAttribute("stone", new Float32BufferAttribute(new Float32Array(count).fill(at), 1));
  return piece.setIndex(geometry.index?.clone() ?? Array.from({ length: count }, (_, vertex) => vertex));
}
