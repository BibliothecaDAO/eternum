import { readFileSync } from "node:fs";
import { Frustum, Matrix4, PerspectiveCamera, SkinnedMesh, Vector3, type AnimationClip } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { encodeGlb, parseGlb } from "../../../scripts/lib/model-io.mjs";
import { FRONTIER_BEAST_SPECIES, type FrontierSpecies } from "./frontier-beast";
import { RIGGED_BEAST_SPECS, RiggedBeastActor } from "./rigged-beasts";

const POSES_PER_SECOND = 5;
const EVERY_NTH_VERTEX = 23;

async function shippedBeast(species: FrontierSpecies): Promise<GLTF> {
  const { json, chunks } = parseGlb(readFileSync(`public${RIGGED_BEAST_SPECS[species].path}`));
  const drawn = /^(EXT_meshopt_compression|KHR_mesh_quantization)$/;
  const shapeOnly = {
    ...json,
    materials: json.materials.map(() => ({})),
    textures: [],
    images: [],
    samplers: [],
    extensionsUsed: json.extensionsUsed.filter((name: string) => drawn.test(name)),
    extensionsRequired: json.extensionsRequired?.filter((name: string) => drawn.test(name)),
  };
  const glb = encodeGlb({ json: shapeOnly, chunks });
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(glb).buffer, "");
}

function skinnedMeshesOf(actor: RiggedBeastActor): SkinnedMesh[] {
  const meshes: SkinnedMesh[] = [];
  actor.root.traverse((node) => {
    if (node instanceof SkinnedMesh) meshes.push(node);
  });
  return meshes;
}

function farthestVertexInReaches(actor: RiggedBeastActor, clip: AnimationClip): number {
  const vertex = new Vector3();
  let farthest = 0;
  actor.mixer.stopAllAction();
  actor.mixer.clipAction(clip).reset().play();
  for (let at = 0; at <= clip.duration; at += 1 / POSES_PER_SECOND) {
    actor.mixer.setTime(at);
    actor.root.updateMatrixWorld(true);
    for (const mesh of nonEmpty(skinnedMeshesOf(actor))) {
      const reach = mesh.boundingSphere!;
      mesh.skeleton.update();
      for (let index = 0; index < mesh.geometry.getAttribute("position").count; index += EVERY_NTH_VERTEX) {
        const away = mesh.getVertexPosition(index, vertex).distanceTo(reach.center) / reach.radius;
        farthest = Math.max(farthest, away);
      }
    }
  }
  return farthest;
}

describe("a rigged beast's reach", () => {
  it.each(FRONTIER_BEAST_SPECIES)(
    "holds every pose the shipped %s plays, so no pose in view is culled",
    async (species) => {
      const gltf = await shippedBeast(species);
      const actor = new RiggedBeastActor(gltf, species);

      for (const clip of nonEmpty(gltf.animations)) {
        const farthest = farthestVertexInReaches(actor, clip);
        expect(farthest, clip.name).toBeGreaterThan(0.1);
        expect(farthest, clip.name).toBeLessThan(1);
      }
      actor.dispose();
    },
  );

  it("draws a beast in view and leaves out one the camera cannot see", async () => {
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 2, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const view = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const actor = new RiggedBeastActor(await shippedBeast("golem"), "golem");
    const drawnAt = (x: number) => {
      actor.setPlacement(new Vector3(x, 0, 0), 0, 1);
      actor.root.updateMatrixWorld(true);
      return nonEmpty(skinnedMeshesOf(actor)).map((mesh) => !mesh.frustumCulled || view.intersectsObject(mesh));
    };

    expect(drawnAt(0)).toEqual([true]);
    expect(drawnAt(40)).toEqual([false]);
    actor.dispose();
  });
});
