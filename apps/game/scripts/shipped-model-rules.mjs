import { binaryChunkOf, parseGlb } from "./lib/model-io.mjs";

const CREATURE_TEXTURE_SIZE = 1_024;
const HERO_TEXTURE_SIZE = 768;
const TEXTURE_SIZE = 480;
const HERO_MODELS = new Set(["new-buildings-opt/castle1.glb"]);
const CREATURE_FOLDER = "frontier/";
const GEOMETRY_COMPRESSION = ["KHR_draco_mesh_compression", "EXT_meshopt_compression"];

export function textureSizeLimit(relativePath, gltf) {
  if (isCreature(relativePath, gltf)) return CREATURE_TEXTURE_SIZE;
  return HERO_MODELS.has(relativePath) ? HERO_TEXTURE_SIZE : TEXTURE_SIZE;
}

export function oversizedTextures(relativePath, glbBytes, readSharedTexture) {
  const limit = textureSizeLimit(relativePath, parseGlb(glbBytes).json);
  return textureImages(glbBytes, readSharedTexture).flatMap(({ index, content }) => {
    const [width, height] = [content.readUInt32LE(20), content.readUInt32LE(24)];
    return width > limit || height > limit
      ? [`${relativePath}: KTX2 image ${index} is ${width}x${height}, over ${limit}px`]
      : [];
  });
}

export function textureImages(glbBytes, readSharedTexture) {
  const glb = parseGlb(glbBytes);
  const { json } = glb;
  const binary = binaryChunkOf(glb)?.data;
  return (json.images ?? []).flatMap((image, index) => {
    if (image.mimeType !== "image/ktx2") return [];
    const stampedHash = image.extras?.eternumContentHash;
    if (typeof image.uri === "string")
      return [{ index, uri: image.uri, content: readSharedTexture(image.uri), stampedHash }];
    const view = json.bufferViews[image.bufferView];
    const at = view.byteOffset ?? 0;
    return [{ index, content: binary.subarray(at, at + view.byteLength), stampedHash }];
  });
}

export const hasGeometryCompression = (gltf) =>
  (gltf.extensionsUsed ?? []).some((extension) => GEOMETRY_COMPRESSION.includes(extension));

export const geometryCompressionOf = (gltf) => ((gltf.skins ?? []).length > 0 ? "meshopt" : "draco");

const isCreature = (relativePath, gltf) => (gltf.skins ?? []).length > 0 || relativePath.startsWith(CREATURE_FOLDER);

const CLIP_START_TOLERANCE_SECONDS = 0.05;

export const clipStartSeconds = (gltf, animation) =>
  Math.min(...animation.samplers.map((sampler) => gltf.accessors[sampler.input].min[0]));

export const lateClipStarts = (gltf) =>
  (gltf.animations ?? []).flatMap((animation) => {
    const start = clipStartSeconds(gltf, animation);
    return start > CLIP_START_TOLERANCE_SECONDS ? [`clip ${animation.name} starts at ${start.toFixed(2)} s`] : [];
  });
