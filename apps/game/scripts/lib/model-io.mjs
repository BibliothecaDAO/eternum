import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { MeshoptDecoder } from "meshoptimizer";

export async function createModelIO() {
  await MeshoptDecoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "meshopt.decoder": MeshoptDecoder,
  });
}

const GLB_MAGIC = 0x46546c67;
const GLB_VERSION = 2;
const GLB_JSON_CHUNK = 0x4e4f534a;
const GLB_BINARY_CHUNK = 0x004e4942;

export function parseGlb(bytes) {
  if (bytes.readUInt32LE(0) !== GLB_MAGIC || bytes.readUInt32LE(4) !== GLB_VERSION) {
    throw new Error("Expected a glTF 2.0 binary");
  }
  const chunks = [];
  let json;
  for (let offset = 12; offset < bytes.length; offset += 8 + bytes.readUInt32LE(offset)) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === GLB_JSON_CHUNK) json = JSON.parse(data.toString("utf8"));
    else chunks.push({ data, type });
  }
  if (!json) throw new Error("GLB has no JSON chunk");
  return { chunks, json };
}

export const binaryChunkOf = (glb) => glb.chunks.find(({ type }) => type === GLB_BINARY_CHUNK);

export const glbWithBinary = (json, binary) => ({ chunks: [{ data: binary, type: GLB_BINARY_CHUNK }], json });

export function encodeGlb(glb) {
  const jsonContent = Buffer.from(JSON.stringify(glb.json), "utf8");
  const jsonPadding = Buffer.alloc((4 - (jsonContent.length % 4)) % 4, 0x20);
  const chunks = [{ data: Buffer.concat([jsonContent, jsonPadding]), type: GLB_JSON_CHUNK }, ...glb.chunks];
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(GLB_VERSION, 4);
  header.writeUInt32LE(12 + chunks.reduce((sum, chunk) => sum + 8 + chunk.data.length, 0), 8);
  return Buffer.concat([
    header,
    ...chunks.flatMap((chunk) => {
      const chunkHeader = Buffer.alloc(8);
      chunkHeader.writeUInt32LE(chunk.data.length, 0);
      chunkHeader.writeUInt32LE(chunk.type, 4);
      return [chunkHeader, chunk.data];
    }),
  ]);
}
