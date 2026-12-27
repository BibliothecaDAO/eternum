import { TROOP_SKINS } from "@bibliothecadao/types";
import * as T from "three";
import { SIDE_HEX } from "@/tokens";
import { carryTroopColors, loadClipTroopTemplate } from "@/three/characters/clip-troops/clip-troop-actor";
import { CLIP_TROOP_MODELS } from "@/three/characters/clip-troops/clip-troop-models";
import { dressTroopInSkin } from "@/three/characters/clip-troops/clip-troop-skin";
import { WebGPURenderer } from "@/three/webgpu-renderer";
import type { RendererSurfaceLike } from "@/three/renderer-backend";
import { isRealmModelPath } from "@/three/constants/scene-constants";
import { SPIRE_MODEL_PATH } from "@/three/structures/spire-kit";
import { gltfLoader, configureGltfTextureSupport } from "@/three/utils/gltf-loader";
import { PROCEDURAL_CHEST_PATH } from "@/three/structures/reward-tile-kit";
import { isGroundLight } from "@/three/structures/procgen-ground-light";

const TROOP_SKIN_MODEL = "troop-skin:";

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
  let bust: T.Object3D | undefined;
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
    } else if (isRealmModelPath(model)) {
      const castle = await castleUnderItsFlag(model);
      object = new T.Group();
      object.add(...castle.instancedMeshes);
      disposeModel = () => castle.dispose();
    } else if (model.startsWith(TROOP_SKIN_MODEL)) {
      const { troop, skin } = await loadTroopInSkin(model.slice(TROOP_SKIN_MODEL.length));
      poseAtIdle(troop.scene, [...troop.clips]);
      object = troop.scene;
      bust = troop.scene.getObjectByName(skin.meshes[skin.dyed]!);
    } else {
      const gltf = await gltfLoader.loadAsync(model);
      poseAtIdle(gltf.scene, gltf.animations);
      object = gltf.scene;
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
    const terrain: T.Object3D[] = [];
    object.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      const materials = Array.isArray(part.material) ? part.material : [part.material];
      if (materials.every((material) => material.name === "Earth") || isGroundLight(part)) terrain.push(part);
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
    camera.position.set(-1.8, bust ? 0.3 : 1.55, 2.1);
    camera.lookAt(0, 0, 0);
    if (bust) frameBust(camera, bust);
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

async function castleUnderItsFlag(model: string) {
  const { SettlementModel } = await import("@/three/structures/settlement-model");
  const { SHOWN_CASTLE_ORDER } = await import("@/three/launcher/castle-model");
  const castle = new SettlementModel(await gltfLoader.loadAsync(model), 1, "realm");
  castle.setMatrixAt(0, new T.Matrix4());
  castle.setOrderAt(0, SHOWN_CASTLE_ORDER);
  castle.setCount(1);
  await castle.prepare();
  return castle;
}

async function loadTroopInSkin(paint: string) {
  const skin = TROOP_SKINS.find((candidate) => candidate.paint === paint);
  if (!skin) throw new Error(`No troop skin is painted ${paint}`);
  const troop = await dressTroopInSkin(await loadClipTroopTemplate(CLIP_TROOP_MODELS[skin.troop]), skin);
  carryTroopColors(troop.scene, new T.Color(SIDE_HEX.own));
  return { troop, skin };
}

const BUST_HEIGHT_IN_HOODS = 1.4;

function frameBust(camera: T.OrthographicCamera, hood: T.Object3D) {
  hood.updateWorldMatrix(true, true);
  camera.updateMatrixWorld(true);
  const seen = new T.Box3().setFromObject(hood).applyMatrix4(camera.matrixWorldInverse);
  const height = (seen.max.y - seen.min.y) * BUST_HEIGHT_IN_HOODS;
  const middle = (seen.min.x + seen.max.x) / 2;
  camera.top = seen.max.y + height * 0.03;
  camera.bottom = camera.top - height;
  camera.left = middle - height / 2;
  camera.right = middle + height / 2;
  camera.updateProjectionMatrix();
}

function poseAtIdle(scene: T.Object3D, clips: T.AnimationClip[]) {
  const idle = clips.find((clip) => clip.name === "idle");
  if (!idle) return;
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(idle).play();
  mixer.update(0);
  scene.updateMatrixWorld(true);
}
