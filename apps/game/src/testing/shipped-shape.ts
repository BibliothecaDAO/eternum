import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { encodeGlb, parseGlb } from "../../scripts/lib/model-io.mjs";

const SHAPE_EXTENSION = /^(EXT_meshopt_compression|KHR_mesh_quantization)$/;

export async function shippedShape(file: string): Promise<GLTF> {
  const { json, chunks } = parseGlb(readFileSync(file));
  const shapeOnly = {
    ...json,
    materials: json.materials.map(() => ({})),
    textures: [],
    images: [],
    samplers: [],
    extensionsUsed: json.extensionsUsed.filter((name: string) => SHAPE_EXTENSION.test(name)),
    extensionsRequired: json.extensionsRequired?.filter((name: string) => SHAPE_EXTENSION.test(name)),
  };
  const glb = encodeGlb({ json: shapeOnly, chunks });
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(glb).buffer, "");
}
