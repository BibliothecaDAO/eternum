import type { AchievementPlace } from "@bibliothecadao/eternum/game-client";
import {
  AnimationMixer,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  FrontSide,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Shape,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import {
  cameraPosition,
  float,
  mix,
  mx_noise_float,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";

import { ASPECT_HYPERSTRUCTURE_SEEDS } from "@/three/race/race-towers";
import { FRONTIER_BEASTS } from "@/three/structures/frontier-beast";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { qualityModelPath } from "@/three/utils/quality-model";

export type TrophyMetal = "stone" | "bronze" | "silver" | "gold";

const METALS: Record<TrophyMetal, { body: string; shine: number; rough: number }> = {
  stone: { body: "#a59a8c", shine: 0, rough: 0.96 },
  bronze: { body: "#b0602c", shine: 0.95, rough: 0.42 },
  silver: { body: "#c3c8cf", shine: 1, rough: 0.34 },
  gold: { body: "#f2ad2c", shine: 1.25, rough: 0.3 },
};

const FIGURES = {
  surface: { path: "troops/knight-t1.glb" },
  dark: { path: FRONTIER_BEASTS.tarrasque.path },
  veil: { path: FRONTIER_BEASTS.hydra.path },
  hollow: { path: FRONTIER_BEASTS.wraith.path },
  rivals: { path: "troops/paladin-t1.glb" },
} as const satisfies Partial<Record<AchievementPlace, { path: string }>>;

export interface Trophy {
  group: Group;
  figure: Object3D;
  cast(metal: TrophyMetal): void;
}

const WIDEST = 0.86;

export const joinedParts = (parts: readonly BufferGeometry[]): BufferGeometry =>
  mergeGeometries(
    parts.map((part) => {
      const bare = part.index ? part.toNonIndexed() : part;
      bare.deleteAttribute("uv");
      return bare;
    }),
  );

const litFrom = (way: readonly [number, number, number], seen: Node<"vec3">, tight: number) =>
  seen
    .dot(vec3(...way).normalize())
    .max(0)
    .pow(tight);

type Worn = Partial<Pick<MeshStandardMaterial, "map" | "normalMap" | "side" | "alphaTest">>;

export const createTrophyMetal = ({ map = null, normalMap = null, side = FrontSide, alphaTest = 0 }: Worn = {}) => {
  const body = uniform(new Color(METALS.stone.body));
  const shine = uniform(0);
  const rough = uniform(METALS.stone.rough);
  const material = new MeshStandardNodeMaterial({ metalness: 0, normalMap, side, alphaTest });
  const carved = map
    ? smoothstep(0.02, 0.62, texture(map, uv()).rgb.dot(vec3(0.3, 0.55, 0.15)))
        .mul(0.5)
        .add(0.62)
    : float(1);
  const grain = mx_noise_float(positionWorld.mul(16)).mul(0.12).add(0.96);
  const toEye = positionWorld.sub(cameraPosition).normalize();
  const seen = toEye.reflect(normalWorld).toVar();
  const room = smoothstep(-0.5, 0.75, seen.y).mul(0.26).add(0.05);
  const fires = litFrom([-0.8, 0.12, 0.6], seen, 7)
    .add(litFrom([0.8, 0.12, 0.6], seen, 7))
    .mul(0.85);
  const window = litFrom([0.15, 0.8, 0.5], seen, 14).mul(1.15);
  const rim = float(1).sub(toEye.negate().dot(normalWorld).max(0)).pow(3).mul(0.4);
  const glint = room.add(window).add(rim).add(fires);
  material.colorNode = body
    .mul(carved)
    .mul(grain)
    .mul(mix(float(1), float(0.5), shine.min(1)));
  if (map && alphaTest > 0) material.opacityNode = texture(map, uv()).a;
  material.roughnessNode = rough;
  material.emissiveNode = mix(vec3(1, 1, 1), vec3(1.12, 0.98, 0.8), fires.min(1))
    .mul(body)
    .mul(glint)
    .mul(carved)
    .mul(shine)
    .add(body.mul(carved).mul(mix(float(0.26), float(0.13), shine.min(1))));
  const cast = (metal: TrophyMetal) => {
    const { body: colour, shine: power, rough: dull } = METALS[metal];
    body.value.set(colour);
    shine.value = power;
    rough.value = dull;
  };
  return { material, cast };
};

const stillPart = (part: Mesh): BufferGeometry => {
  part.updateWorldMatrix(true, false);
  const { geometry } = part;
  const [at, facing, seam] = [
    geometry.getAttribute("position"),
    geometry.getAttribute("normal"),
    geometry.getAttribute("uv"),
  ];
  const turned = new Matrix3().getNormalMatrix(part.matrixWorld);
  const still = new BufferGeometry();
  const positions = new Float32Array(at.count * 3);
  const normals = new Float32Array(at.count * 3);
  const [spot, ahead, normal] = [new Vector3(), new Vector3(), new Vector3()];
  for (let index = 0; index < at.count; index++) {
    spot.fromBufferAttribute(at, index);
    normal.fromBufferAttribute(facing, index).normalize();
    if (part instanceof SkinnedMesh) {
      ahead.copy(spot).addScaledVector(normal, 0.01);
      part.applyBoneTransform(index, spot);
      part.applyBoneTransform(index, ahead);
      normal.copy(ahead).sub(spot);
    }
    spot.applyMatrix4(part.matrixWorld).toArray(positions, index * 3);
    normal
      .applyMatrix3(turned)
      .normalize()
      .toArray(normals, index * 3);
  }
  still.setAttribute("position", new BufferAttribute(positions, 3));
  still.setAttribute("normal", new BufferAttribute(normals, 3));
  if (seam) {
    const seams = new Float32Array(at.count * 2);
    for (let index = 0; index < at.count; index++) seams.set([seam.getX(index), seam.getY(index)], index * 2);
    still.setAttribute("uv", new BufferAttribute(seams, 2));
  }
  if (geometry.index) still.setIndex(geometry.index.clone());
  return still;
};

const castFigure = async ({ path }: { path: string }) => {
  const gltf = await gltfLoader.loadAsync(qualityModelPath(path));
  const posed = clone(gltf.scene);
  const idle = gltf.animations.find(({ name }) => /idle/i.test(name)) ?? gltf.animations[0];
  if (idle) {
    const mixer = new AnimationMixer(posed);
    mixer.clipAction(idle).play();
    mixer.update(0.3);
  }
  posed.updateMatrixWorld(true);
  const figure = new Group();
  const casts: Trophy["cast"][] = [];
  posed.traverseVisible((part) => {
    if (!(part instanceof Mesh)) return;
    const { material, cast } = createTrophyMetal([part.material].flat()[0] as MeshStandardMaterial);
    casts.push(cast);
    figure.add(new Mesh(stillPart(part), material));
  });
  return { figure, casts };
};

const castTower = () => {
  const tower = new HyperstructureModel(1);
  tower.setCount(1);
  tower.setMatrixAt(0, new Matrix4());
  tower.setConstructionAt(0, { entityId: ASPECT_HYPERSTRUCTURE_SEEDS[3], progress: 100, completed: true });
  const at = new Matrix4();
  const parts = tower.instancedMeshes.flatMap((mesh) => {
    mesh.getMatrixAt(0, at);
    if (Math.abs(at.determinant()) < 1e-9 || mesh.name === "activation") return [];
    const part = mesh.geometry.clone().applyMatrix4(at);
    for (const name of Object.keys(part.attributes))
      if (name !== "position" && name !== "normal") part.deleteAttribute(name);
    return [part.index ? part.toNonIndexed() : part];
  });
  const { material, cast } = createTrophyMetal();
  const figure = new Group().add(new Mesh(mergeGeometries(parts), material));
  return { figure, casts: [cast] };
};

const CROWN_POINTS = [
  { x: -0.5, y: 0.74 },
  { x: -0.25, y: 0.8 },
  { x: 0, y: 0.86 },
  { x: 0.25, y: 0.8 },
  { x: 0.5, y: 0.74 },
] as const;
const CROWN_VALLEY = 0.64;
const CROWN_FOOT = 0.66;

const crownPlate = () => {
  const shape = new Shape().moveTo(-CROWN_FOOT, 0).lineTo(CROWN_POINTS[0].x, CROWN_POINTS[0].y);
  CROWN_POINTS.slice(1).forEach(({ x, y }, index) => {
    shape.lineTo((x + CROWN_POINTS[index]!.x) / 2, CROWN_VALLEY).lineTo(x, y);
  });
  shape.lineTo(CROWN_FOOT, 0).closePath();
  return new ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
};

const castThrone = (velvet: MeshStandardMaterial) => {
  const { material, cast } = createTrophyMetal();
  const parts = { metal: [] as BufferGeometry[], velvet: [] as BufferGeometry[] };
  const add = (geometry: BufferGeometry, x: number, y: number, z: number, finish: keyof typeof parts = "metal") =>
    void parts[finish].push(geometry.translate(x, y, z));
  add(new BoxGeometry(1.2, 0.5, 0.95), 0, 0.25, 0);
  add(new BoxGeometry(0.95, 0.16, 0.8), 0, 0.56, 0.05, "velvet");
  add(new BoxGeometry(1.16, 1.9, 0.2), 0, 1.4, -0.42);
  add(new BoxGeometry(0.84, 1.45, 0.08), 0, 1.35, -0.3, "velvet");
  add(crownPlate(), 0, 2.34, -0.52);
  for (const { x, y } of CROWN_POINTS) add(new SphereGeometry(0.1, 16, 12), x, 2.34 + y, -0.42);
  for (const side of [-1, 1]) {
    add(new BoxGeometry(0.18, 0.42, 0.95), side * 0.56, 0.75, 0);
    add(new SphereGeometry(0.13, 16, 12), side * 0.56, 1.02, 0.42);
    add(new CylinderGeometry(0.08, 0.1, 2.5, 12), side * 0.6, 1.3, -0.42);
    add(new SphereGeometry(0.14, 16, 12), side * 0.6, 2.62, -0.42);
  }
  const figure = new Group().add(
    new Mesh(joinedParts(parts.metal), material),
    new Mesh(joinedParts(parts.velvet), velvet),
  );
  return { figure, casts: [cast] };
};

const figureOf = (place: AchievementPlace, velvet: MeshStandardMaterial) => {
  if (place === "deep") return castTower();
  if (place === "realm") return castThrone(velvet);
  return castFigure(FIGURES[place]);
};

export async function raiseTrophy(
  place: AchievementPlace,
  tall: number,
  velvet: MeshStandardMaterial,
): Promise<Trophy> {
  const { figure, casts } = await figureOf(place, velvet);
  figure.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
  });
  const box = new Box3().setFromObject(figure, true);
  const size = box.getSize(new Vector3());
  const middle = box.getCenter(new Vector3());
  const scale = Math.min(tall / size.y, (tall * WIDEST) / Math.max(size.x, size.z * 0.7));
  figure.scale.multiplyScalar(scale);
  figure.position.set(-middle.x * scale, -box.min.y * scale, -middle.z * scale);
  const group = new Group().add(figure);
  return { group, figure, cast: (metal) => casts.forEach((cast) => cast(metal)) };
}
