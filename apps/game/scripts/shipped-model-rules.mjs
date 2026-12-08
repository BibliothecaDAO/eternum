const CREATURE_TEXTURE_SIZE = 1_024;
const HERO_TEXTURE_SIZE = 768;
const TEXTURE_SIZE = 480;
const HERO_MODELS = new Set(["new-buildings-opt/castle1.glb"]);
const CREATURE_FOLDER = "frontier/";
const GEOMETRY_COMPRESSION = ["KHR_draco_mesh_compression", "EXT_meshopt_compression"];
const JSON_CHUNK = 0x4e4f534a;
const BINARY_CHUNK = 0x004e4942;

export function textureSizeLimit(relativePath, gltf) {
  if (isCreature(relativePath, gltf)) return CREATURE_TEXTURE_SIZE;
  return HERO_MODELS.has(relativePath) ? HERO_TEXTURE_SIZE : TEXTURE_SIZE;
}

export function oversizedTextures(relativePath, glbBytes, readSharedTexture) {
  const limit = textureSizeLimit(relativePath, readGlbChunks(glbBytes).json);
  return textureImages(glbBytes, readSharedTexture).flatMap(({ index, content }) => {
    const [width, height] = [content.readUInt32LE(20), content.readUInt32LE(24)];
    return width > limit || height > limit
      ? [`${relativePath}: KTX2 image ${index} is ${width}x${height}, over ${limit}px`]
      : [];
  });
}

export function textureImages(glbBytes, readSharedTexture) {
  const { json, binary } = readGlbChunks(glbBytes);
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

function readGlbChunks(glbBytes) {
  const chunks = new Map();
  for (let offset = 12; offset < glbBytes.length; offset += 8 + glbBytes.readUInt32LE(offset)) {
    const length = glbBytes.readUInt32LE(offset);
    chunks.set(glbBytes.readUInt32LE(offset + 4), glbBytes.subarray(offset + 8, offset + 8 + length));
  }
  return { json: JSON.parse(chunks.get(JSON_CHUNK).toString("utf8")), binary: chunks.get(BINARY_CHUNK) };
}
