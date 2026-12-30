import { BufferAttribute, type BufferGeometry, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type ShoneMaterial = MeshStandardMaterial & { emissiveNode?: unknown };
type PlainMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

const JOINED_FIELDS = ["position", "normal"] as const;

export function joinStill(objects: readonly Object3D[]): Mesh[] {
  const byFinish = Map.groupBy(objects.flatMap(plainMeshesIn), finishOf);
  return [...byFinish.values()].filter((meshes) => meshes.length > 1).map(joined);
}

function plainMeshesIn(object: Object3D): PlainMesh[] {
  object.updateWorldMatrix(true, true);
  const found: PlainMesh[] = [];
  object.traverseVisible((part) => {
    if (isPlain(part)) found.push(part);
  });
  return found;
}

const isPlain = (part: Object3D): part is PlainMesh =>
  part.constructor === Mesh &&
  (part as Mesh).geometry.index !== null &&
  JOINED_FIELDS.every((name) => (part as Mesh).geometry.getAttribute(name)?.array instanceof Float32Array) &&
  ((part as Mesh).material as MeshStandardMaterial).constructor === MeshStandardMaterial &&
  isPainted((part as PlainMesh).material);

const isPainted = ({ map, normalMap, transparent, vertexColors, emissive }: MeshStandardMaterial): boolean =>
  !map && !normalMap && !transparent && !vertexColors && emissive.getHex() === 0;

const finishOf = ({ material, castShadow, receiveShadow }: PlainMesh): string =>
  [
    material.customProgramCacheKey(),
    material.roughness,
    material.metalness,
    material.flatShading,
    material.side,
    castShadow,
    receiveShadow,
  ].join();

const shineOf = (material: ShoneMaterial): Partial<ShoneMaterial> =>
  material.emissiveNode
    ? { emissiveNode: material.emissiveNode, customProgramCacheKey: material.customProgramCacheKey }
    : {};

function joined(meshes: readonly PlainMesh[]): Mesh {
  const [first] = meshes;
  const material = Object.assign(first!.material.clone(), shineOf(first!.material));
  material.color.set(1, 1, 1);
  material.vertexColors = true;
  const mesh = new Mesh(mergeGeometries(meshes.map(colouredWhereItStands)), material);
  mesh.name = "still parts";
  mesh.castShadow = first!.castShadow;
  mesh.receiveShadow = first!.receiveShadow;
  meshes.forEach((part) => part.removeFromParent());
  new Set(meshes.map(({ geometry }) => geometry)).forEach((geometry) => geometry.dispose());
  return mesh;
}

function colouredWhereItStands({ geometry, material, matrixWorld }: PlainMesh): BufferGeometry {
  const part = geometry.clone().applyMatrix4(matrixWorld);
  for (const name of Object.keys(part.attributes))
    if (!JOINED_FIELDS.some((kept) => kept === name)) part.deleteAttribute(name);
  const { count } = part.getAttribute("position");
  const colours = Float32Array.from({ length: count * 3 }, (_, at) => material.color.toArray()[at % 3]!);
  return part.setAttribute("color", new BufferAttribute(colours, 3));
}
