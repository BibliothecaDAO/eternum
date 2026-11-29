import * as T from "three";
import { WebGPURenderer } from "three/webgpu";
import type { RendererSurfaceLike } from "@/three/renderer-backend";
import { SPIRE_MODEL_PATH } from "@/three/structures/spire-kit";
import { gltfLoader, configureGltfTextureSupport } from "@/three/utils/gltf-loader";
import { PROCEDURAL_CHEST_PATH, PROCEDURAL_RIFT_PATH } from "@/three/structures/reward-tile-kit";
import { sampleRiftGround } from "@/three/terrain/terrain-rift";
import { riftGroundLook } from "@/three/terrain/terrain-rift-node";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, float, positionLocal, vec3 } from "three/tsl";

export async function renderModel(model: string, pixels = 384) {
  const Renderer = WebGPURenderer as unknown as new (options: {
    alpha: boolean;
    antialias: boolean;
    forceWebGL: boolean;
  }) => RendererSurfaceLike & {
    init(): Promise<void>;
    setClearColor(color: number, alpha: number): void;
    compileAsync(object: T.Object3D, camera: T.Camera): Promise<unknown>;
  };
  const renderer = new Renderer({ alpha: true, antialias: true, forceWebGL: true });
  renderer.setSize(pixels, pixels);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = model === SPIRE_MODEL_PATH ? 1.7 : 1.3;
  await renderer.init();
  configureGltfTextureSupport(renderer);
  let object: T.Group | undefined;
  let disposeModel: (() => void) | undefined;
  try {
    if (model === "procedural:hyperstructure") {
      const { HyperstructureModel } = await import("@/three/structures/hyperstructure-model");
      const built = new HyperstructureModel(1);
      built.setMatrixAt(0, new T.Matrix4());
      built.setConstructionAt(0, { entityId: 17, progress: 100, completed: true });
      built.setCount(1);
      object = new T.Group();
      object.add(...built.instancedMeshes);
      disposeModel = () => built.dispose();
    } else {
      object = (await gltfLoader.loadAsync(model)).scene;
    }
    if (model === PROCEDURAL_CHEST_PATH) {
      const { ChestPresentation } = await import("@/three/rewards/chest-presentation");
      new ChestPresentation(object).faceCamera(new T.Vector3(-1.8, 1.55, 2.1));
      const body = object.getObjectByName("ChestBody");
      if (!body) throw new Error("Chest model must contain ChestBody for its icon.");
      object.updateMatrixWorld(true);
      const subject = new T.Group();
      subject.attach(body);
      object.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        part.geometry.dispose();
        for (const material of Array.isArray(part.material) ? part.material : [part.material]) material.dispose();
      });
      object = subject;
    }
    if (model === PROCEDURAL_RIFT_PATH) object.add(createRiftTileGround());
    const terrain: T.Object3D[] = [];
    object.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      const materials = Array.isArray(part.material) ? part.material : [part.material];
      if (materials.every((material) => material.name === "Earth") || part.name.startsWith("OUTCROP"))
        terrain.push(part);
    });
    for (const part of terrain) part.removeFromParent();
    const bounds = new T.Box3().setFromObject(object);
    const size = bounds.getSize(new T.Vector3());
    const center = bounds.getCenter(new T.Vector3());
    const scale = 1 / Math.max(size.x, size.y, size.z);
    object.scale.multiplyScalar(scale);
    object.position.sub(center.multiplyScalar(scale));
    const scene = new T.Scene();
    scene.add(object, new T.HemisphereLight(0xf3f6ff, 0x746955, 2.5));
    const key = new T.DirectionalLight(0xffecd4, 3);
    key.position.set(-3, 6, 8);
    scene.add(key);
    const camera = new T.OrthographicCamera(-0.7, 0.7, 0.7, -0.7, 0.01, 20);
    camera.position.set(-1.8, 1.55, 2.1);
    camera.lookAt(0, 0, 0);
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/png");
  } finally {
    if (disposeModel) disposeModel();
    else
      object?.traverse((child) => {
        if (!(child instanceof T.Mesh)) return;
        child.geometry?.dispose();
        for (const material of Array.isArray(child.material)
          ? child.material
          : child.material
            ? [child.material]
            : []) {
          for (const value of Object.values(material)) if (value instanceof T.Texture) value.dispose();
          material.dispose();
        }
      });
    renderer.dispose();
    renderer.domElement.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

const RIFT_TILE_STEPS = 32;
const RIFT_TILE_SKIRT = -0.45;

function createRiftTileGround(): T.Mesh {
  const positions: number[] = [];
  const rift: number[] = [];
  const indices: number[] = [];
  const vertex = (x: number, z: number, skirt = false) => {
    const ground = sampleRiftGround(x, z);
    positions.push(x, skirt ? RIFT_TILE_SKIRT : ground.offset, z);
    rift.push(skirt ? 0 : ground.depth, skirt ? 0 : ground.glow, ground.along);
    return positions.length / 3 - 1;
  };
  const corners = Array.from({ length: 6 }, (_, k) => [
    Math.cos(Math.PI / 6 + (k * Math.PI) / 3),
    Math.sin(Math.PI / 6 + (k * Math.PI) / 3),
  ]);
  for (let wedge = 0; wedge < 6; wedge += 1) {
    const [ax, az] = corners[wedge];
    const [bx, bz] = corners[(wedge + 1) % 6];
    const rows: number[][] = [];
    for (let row = 0; row <= RIFT_TILE_STEPS; row += 1) {
      rows.push([]);
      for (let column = 0; column <= RIFT_TILE_STEPS - row; column += 1) {
        const a = row / RIFT_TILE_STEPS;
        const b = column / RIFT_TILE_STEPS;
        rows[row].push(vertex(ax * a + bx * b, az * a + bz * b));
      }
    }
    for (let row = 0; row < RIFT_TILE_STEPS; row += 1) {
      for (let column = 0; column < RIFT_TILE_STEPS - row; column += 1) {
        indices.push(rows[row][column], rows[row][column + 1], rows[row + 1][column]);
        if (column < RIFT_TILE_STEPS - row - 1)
          indices.push(rows[row + 1][column], rows[row][column + 1], rows[row + 1][column + 1]);
      }
    }
    const top = [vertex(ax, az), vertex(bx, bz)];
    const bottom = [vertex(ax, az, true), vertex(bx, bz, true)];
    indices.push(top[0], bottom[0], top[1], top[1], bottom[0], bottom[1]);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aRift", new T.Float32BufferAttribute(rift, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: T.DoubleSide });
  const look = riftGroundLook({
    rift: attribute<"vec3">("aRift", "vec3"),
    albedo: vec3(...new T.Color("#6f8a45").toArray()),
    at: positionLocal.xz,
    time: float(0),
  });
  material.colorNode = look.get("albedo") as never;
  material.emissiveNode = look.get("glow") as never;
  return new T.Mesh(geometry, material);
}
