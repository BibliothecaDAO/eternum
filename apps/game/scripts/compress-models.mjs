import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  clipStartSeconds,
  GEOMETRY_COMPRESSION,
  geometryCompressionOf,
  hasGeometryCompression,
  lateClipStarts,
  oversizedTextures,
  stillChannels,
  textureImages,
  textureSizeLimit,
} from "./shipped-model-rules.mjs";
import { binaryChunkOf, createModelIO, encodeGlb, parseGlb } from "./lib/model-io.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const modelsRoot = resolve(appRoot, "public/models");
const gltfTransform = resolve(appRoot, "node_modules/.bin/gltf-transform");
const technicalTextureSlots = "{normalTexture,occlusionTexture,metallicRoughnessTexture}";
const colorTextureSlots = "{baseColorTexture,emissiveTexture}";
const maxModelPayloadBytes = 80 * 1_024 * 1_024;
const sharedTexturesFolder = "shared-textures";

await main();

async function main() {
  const args = process.argv.slice(2);
  const requestedModel = readRequestedModel(args);
  const modelPaths = listModelPaths(requestedModel);
  if (args.includes("--stamp-only")) {
    const summary = modelPaths.reduce(
      (result, modelPath) => {
        const stamp = stampTextureContentHashes(modelPath);
        result.stampedTextureCount += stamp.textureCount;
        if (stamp.changed) result.changedModelCount += 1;
        return result;
      },
      { changedModelCount: 0, stampedTextureCount: 0 },
    );
    process.stdout.write(`${JSON.stringify({ modelCount: modelPaths.length, ...summary })}\n`);
    return;
  }

  requireTool(gltfTransform, "Install workspace dependencies before compressing models.");
  requireCommand("ktx", "Install Khronos KTX-Software and put `ktx` on PATH.");

  const beforeBytes = payloadBytes(modelPaths);
  // Keep the completed output beside the source tree so each final rename is
  // atomic and cannot fail at the cross-filesystem boundary of the OS temp dir.
  const outputParent = requestedModel ? dirname(modelPaths[0]) : dirname(modelsRoot);
  const outputRoot = mkdtempSync(join(outputParent, ".model-compression-"));
  const unregisterSignalCleanup = registerSignalCleanup(outputRoot);
  const transformed = [];

  try {
    for (const [index, modelPath] of modelPaths.entries()) {
      const relativePath = relative(modelsRoot, modelPath);
      const outputPath = join(outputRoot, `${index}.glb`);
      process.stdout.write(`[models ${index + 1}/${modelPaths.length}] ${relativePath}\n`);
      await transformModel(modelPath, outputPath, relativePath);
      stampTextureContentHashes(outputPath);
      assertCompressedTextures(outputPath, relativePath, dirname(modelPath));
      transformed.push({ outputPath, modelPath });
    }

    if (!requestedModel) {
      assertModelPayloadTarget(transformed.map(({ outputPath }) => outputPath));
    }

    for (const { outputPath, modelPath } of transformed) {
      renameSync(outputPath, modelPath);
    }
    shareIdenticalTextures(modelPaths);

    const afterBytes = payloadBytes(modelPaths);
    process.stdout.write(
      `${JSON.stringify({
        afterBytes,
        beforeBytes,
        modelCount: modelPaths.length,
        reductionPercent: Number((((beforeBytes - afterBytes) / beforeBytes) * 100).toFixed(2)),
      })}\n`,
    );
  } finally {
    unregisterSignalCleanup();
    rmSync(outputRoot, { recursive: true, force: true });
  }
}

function stampTextureContentHashes(modelPath) {
  const glb = readGlb(modelPath);
  const binaryChunk = binaryChunkOf(glb)?.data;
  if (!binaryChunk) return { changed: false, textureCount: 0 };

  let changed = false;
  let stampedTextureCount = 0;
  for (const image of glb.json.images ?? []) {
    if (!Number.isInteger(image.bufferView)) continue;
    const bufferView = glb.json.bufferViews?.[image.bufferView];
    if (!bufferView) continue;

    const byteOffset = bufferView.byteOffset ?? 0;
    const content = binaryChunk.subarray(byteOffset, byteOffset + bufferView.byteLength);
    const contentHash = createHash("sha256").update(content).digest("hex");
    stampedTextureCount += 1;
    if (image.extras?.eternumContentHash === contentHash) continue;
    image.extras = { ...image.extras, eternumContentHash: contentHash };
    changed = true;
  }

  if (changed) writeGlb(modelPath, glb);
  return { changed, textureCount: stampedTextureCount };
}

function shareIdenticalTextures(modelPaths) {
  const folders = new Set(modelPaths.map((modelPath) => dirname(modelPath)).filter(isShippedFolder));
  for (const folder of folders) shareFolderTextures(folder);
}

function isShippedFolder(folder) {
  return folder === modelsRoot || folder.startsWith(`${modelsRoot}/`);
}

function shareFolderTextures(folder) {
  const images = listFolderModels(folder).flatMap((modelPath) =>
    textureImages(readFileSync(modelPath), sharedTextureReader(folder)).map((image) => ({ ...image, modelPath })),
  );
  const sharedByModel = new Map();
  for (const copies of groupBy(images, (image) => texturePixelsKey(image.content)).values()) {
    if (copies.length < 2) continue;
    const kept = copies.reduce((best, image) => (isPreferredSharedCopy(image, best) ? image : best));
    const shared = writeSharedTexture(folder, kept.content);
    for (const { modelPath, index } of copies) {
      if (!sharedByModel.has(modelPath)) sharedByModel.set(modelPath, new Map());
      sharedByModel.get(modelPath).set(index, shared);
    }
  }
  for (const [modelPath, shared] of sharedByModel) pointImagesAtSharedTextures(modelPath, shared);
  removeUnnamedSharedTextures(folder);
}

function listFolderModels(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".glb"))
    .map((entry) => join(folder, entry.name))
    .sort();
}

function sharedTextureReader(folder) {
  return (uri) => readFileSync(join(folder, uri));
}

function contentHashOf(content) {
  return createHash("sha256").update(content).digest("hex");
}

function isPreferredSharedCopy(image, best) {
  if (image.content.length !== best.content.length) return image.content.length < best.content.length;
  return contentHashOf(image.content) < contentHashOf(best.content);
}

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}

function texturePixelsKey(content) {
  const workspace = mkdtempSync(join(tmpdir(), "eternum-texture-"));
  try {
    const texturePath = join(workspace, "texture.ktx2");
    const levelsPath = join(workspace, "levels");
    writeFileSync(texturePath, content);
    mkdirSync(levelsPath);
    const result = spawnSync("ktx", ["extract", "--transcode", "rgba8", "--level", "all", texturePath, levelsPath], {
      encoding: "utf8",
    });
    if (result.status !== 0) throw new Error(`ktx extract failed:\n${result.stdout}${result.stderr}`);
    const key = createHash("sha256").update(textureEncodingOf(content));
    for (const level of readdirSync(levelsPath).sort()) key.update(readFileSync(join(levelsPath, level)));
    return key.digest("hex");
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

function textureEncodingOf(content) {
  const descriptorAt = content.readUInt32LE(48);
  return Buffer.concat([
    content.subarray(12, 16),
    content.subarray(44, 48),
    content.subarray(descriptorAt + 12, descriptorAt + 16),
  ]);
}

function writeSharedTexture(folder, content) {
  const contentHash = contentHashOf(content);
  const uri = `${sharedTexturesFolder}/${contentHash.slice(0, 16)}.ktx2`;
  mkdirSync(join(folder, sharedTexturesFolder), { recursive: true });
  if (!existsSync(join(folder, uri))) writeFileSync(join(folder, uri), content);
  return { uri, contentHash };
}

function pointImagesAtSharedTextures(modelPath, shared) {
  const glb = readGlb(modelPath);
  let changed = false;
  for (const [index, { uri, contentHash }] of shared) {
    const image = glb.json.images[index];
    if (image.uri === uri && image.extras?.eternumContentHash === contentHash) continue;
    delete image.bufferView;
    Object.assign(image, { uri, extras: { ...image.extras, eternumContentHash: contentHash } });
    changed = true;
  }
  if (!changed) return;
  dropUnnamedBufferViews(glb);
  writeGlb(modelPath, glb);
}

function dropUnnamedBufferViews(glb) {
  const named = new Set();
  visitBufferViewIndices(glb.json, (holder, key) => named.add(holder[key]));
  const keptIndices = (glb.json.bufferViews ?? []).flatMap((_, index) => (named.has(index) ? [index] : []));
  const newIndexOf = new Map(keptIndices.map((oldIndex, newIndex) => [oldIndex, newIndex]));
  visitBufferViewIndices(glb.json, (holder, key) => {
    holder[key] = newIndexOf.get(holder[key]);
  });
  glb.json.bufferViews = keptIndices.map((index) => glb.json.bufferViews[index]);
  packBinaryChunk(glb);
}

function visitBufferViewIndices(value, visit) {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (key === "bufferView" && Number.isInteger(child)) visit(value, key);
    else visitBufferViewIndices(child, visit);
  }
}

function packBinaryChunk(glb) {
  const chunk = binaryChunkOf(glb);
  const regions = groupBy(
    (glb.json.bufferViews ?? []).flatMap((view) =>
      [view, view.extensions?.EXT_meshopt_compression].filter((range) => range && (range.buffer ?? 0) === 0),
    ),
    (range) => `${range.byteOffset ?? 0}:${range.byteLength}`,
  );
  const parts = [];
  let length = 0;
  let previousEnd = 0;
  for (const ranges of [...regions.values()].sort((left, right) => offsetOf(left[0]) - offsetOf(right[0]))) {
    const [from, byteLength] = [offsetOf(ranges[0]), ranges[0].byteLength];
    if (from < previousEnd) throw new Error("Cannot pack a GLB whose buffer views partly overlap");
    previousEnd = from + byteLength;
    const padding = (16 - (length % 16)) % 16;
    parts.push(Buffer.alloc(padding), chunk.data.subarray(from, from + byteLength));
    for (const range of ranges) range.byteOffset = length + padding;
    length += padding + byteLength;
  }
  glb.json.buffers[0].byteLength = length;
  chunk.data = Buffer.concat([...parts, Buffer.alloc((4 - (length % 4)) % 4)]);
}

function offsetOf(range) {
  return range.byteOffset ?? 0;
}

function removeUnnamedSharedTextures(folder) {
  const texturesPath = join(folder, sharedTexturesFolder);
  if (!existsSync(texturesPath)) return;
  const named = new Set(
    listFolderModels(folder).flatMap((modelPath) =>
      (readGlb(modelPath).json.images ?? []).flatMap((image) => (typeof image.uri === "string" ? [image.uri] : [])),
    ),
  );
  for (const file of readdirSync(texturesPath)) {
    if (file.endsWith(".ktx2") && !named.has(`${sharedTexturesFolder}/${file}`)) rmSync(join(texturesPath, file));
  }
}

function registerSignalCleanup(outputRoot) {
  const handleInterrupt = () => {
    rmSync(outputRoot, { recursive: true, force: true });
    process.exit(130);
  };
  process.once("SIGINT", handleInterrupt);
  process.once("SIGTERM", handleInterrupt);

  return () => {
    process.off("SIGINT", handleInterrupt);
    process.off("SIGTERM", handleInterrupt);
  };
}

async function transformModel(modelPath, outputPath, relativePath) {
  const workspace = mkdtempSync(join(tmpdir(), "eternum-model-"));
  try {
    const repairedPath = repairDanglingTextureReferences(modelPath, join(workspace, "repaired.glb"));
    const timedPath = startClipsAtZero(repairedPath, join(workspace, "timed.glb"), relativePath);
    const movingPath = await dropStillChannels(timedPath, workspace);
    const sourcePath = mergeUntexturedMaterials(movingPath, workspace);
    const texturedPath = compressTextures(sourcePath, workspace, relativePath);
    compressUncompressedGeometry(texturedPath, outputPath);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

function startClipsAtZero(inputPath, outputPath, relativePath) {
  const glb = readGlb(inputPath);
  if (lateClipStarts(glb.json).length === 0) return inputPath;
  if (hasGeometryCompression(glb.json)) {
    throw new Error(`${relativePath}: ${lateClipStarts(glb.json).join(", ")}; compress it again from its source`);
  }
  const binary = binaryChunkOf(glb).data;
  for (const animation of glb.json.animations) shiftClip(glb.json, binary, animation);
  writeGlb(outputPath, glb);
  return outputPath;
}

function shiftClip(gltf, binary, animation) {
  const start = clipStartSeconds(gltf, animation);
  for (const input of new Set(animation.samplers.map((sampler) => sampler.input))) {
    const accessor = gltf.accessors[input];
    const at = (gltf.bufferViews[accessor.bufferView].byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    for (let index = 0; index < accessor.count; index++) {
      binary.writeFloatLE(binary.readFloatLE(at + index * 4) - start, at + index * 4);
    }
    accessor.min = [accessor.min[0] - start];
    accessor.max = [accessor.max[0] - start];
  }
}

async function dropStillChannels(inputPath, workspace) {
  if (!hasAnimationToTrim(readGlb(inputPath).json)) return inputPath;
  const io = await createModelIO();
  const document = await io.read(inputPath);
  const still = stillChannels(document);
  if (still.length === 0) return inputPath;
  for (const channel of still) removeChannel(channel);
  document.getRoot().listExtensionsUsed().find(isGeometryCompression)?.dispose();
  const movingPath = join(workspace, "moving.glb");
  const sharedPath = join(workspace, "shared-keys.glb");
  await io.write(movingPath, document);
  runGltfTransform(["dedup", movingPath, sharedPath]);
  return sharedPath;
}

function removeChannel(channel) {
  const sampler = channel.getSampler();
  channel.dispose();
  if (sampler.listParents().some((parent) => parent.propertyType === "AnimationChannel")) return;
  const accessors = [sampler.getInput(), sampler.getOutput()];
  sampler.dispose();
  for (const accessor of accessors) if (isUnused(accessor)) accessor.dispose();
}

function hasAnimationToTrim(gltf) {
  return (gltf.animations ?? []).length > 0 && !(gltf.extensionsUsed ?? []).includes("KHR_draco_mesh_compression");
}

function isGeometryCompression(extension) {
  return GEOMETRY_COMPRESSION.includes(extension.extensionName);
}

function isUnused(property) {
  return property.listParents().every((parent) => parent.propertyType === "Root");
}

function mergeUntexturedMaterials(inputPath, workspace) {
  const { json } = readGlb(inputPath);
  const untextured = (json.materials ?? []).filter((material) => !hasTextureSlot(material));
  if ((json.skins ?? []).length === 0 || untextured.length < 2) return inputPath;
  const palettedPath = join(workspace, "paletted.glb");
  const joinedPath = join(workspace, "joined.glb");
  runGltfTransform(["palette", inputPath, palettedPath, "--min", "2"]);
  runGltfTransform(["join", palettedPath, joinedPath, "--keepMeshes", "true"]);
  return joinedPath;
}

function hasTextureSlot(material) {
  const slots = new Set();
  collectTextureSlots(material, slots);
  return slots.size > 0;
}

function compressTextures(sourcePath, workspace, relativePath) {
  const modelProfile = inspectModelProfile(sourcePath);
  if (modelProfile.isFullyCompressed || modelProfile.textureSlots.size === 0) return sourcePath;

  const normalizedPath = normalizeTextureInput(sourcePath, workspace, modelProfile);
  const resizedPath = resizeTextureInput(
    normalizedPath,
    workspace,
    textureSizeLimit(relativePath, readGlb(sourcePath).json),
  );
  const technicalPath = compressTechnicalTextures(resizedPath, workspace, modelProfile);
  const colorPath = join(workspace, "compressed-textures.glb");
  compressColorTextures(technicalPath, colorPath, modelProfile);
  const texturedPath = join(workspace, "textured.glb");
  restoreGeometryCompression(colorPath, texturedPath, modelProfile);
  return texturedPath;
}

function compressUncompressedGeometry(inputPath, outputPath) {
  const gltf = readGlb(inputPath).json;
  if (hasGeometryCompression(gltf)) {
    copyFileSync(inputPath, outputPath);
    return;
  }

  if (geometryCompressionOf(gltf) === "meshopt")
    runGltfTransform(["meshopt", inputPath, outputPath, "--level", "medium"]);
  else runGltfTransform(["draco", inputPath, outputPath]);
}

function normalizeTextureInput(sourcePath, workspace, modelProfile) {
  if (!modelProfile.hasWebpTextures) {
    return sourcePath;
  }

  // KTX-Software accepts PNG/JPEG inputs, while much of the current corpus
  // embeds WebP. Normalize before resizing because gltf-transform's resize
  // command intentionally ignores WebP inputs.
  const normalizedPath = join(workspace, "normalized.glb");
  runGltfTransform(["png", sourcePath, normalizedPath, "--formats", "webp", "--slots", "*"]);
  return normalizedPath;
}

function resizeTextureInput(inputPath, workspace, textureSizeLimit) {
  const resizedPath = join(workspace, "texture-input.glb");
  runGltfTransform([
    "resize",
    inputPath,
    resizedPath,
    "--width",
    `${textureSizeLimit}`,
    "--height",
    `${textureSizeLimit}`,
  ]);
  return resizedPath;
}

function compressTechnicalTextures(inputPath, workspace, modelProfile) {
  if (!hasAnyTextureSlot(modelProfile, ["normalTexture", "occlusionTexture", "metallicRoughnessTexture"])) {
    return inputPath;
  }

  const compressedPath = join(workspace, "uastc.glb");
  runGltfTransform([
    "uastc",
    inputPath,
    compressedPath,
    "--slots",
    technicalTextureSlots,
    "--level",
    "2",
    "--rdo",
    "--rdo-lambda",
    "0.5",
    "--zstd",
    "18",
    "--jobs",
    "8",
  ]);
  return compressedPath;
}

function compressColorTextures(inputPath, outputPath, modelProfile) {
  if (!hasAnyTextureSlot(modelProfile, ["baseColorTexture", "emissiveTexture"])) {
    copyFileSync(inputPath, outputPath);
    return;
  }

  runGltfTransform(["etc1s", inputPath, outputPath, "--slots", colorTextureSlots, "--quality", "180", "--jobs", "8"]);
}

function hasAnyTextureSlot(modelProfile, candidates) {
  return candidates.some((slot) => modelProfile.textureSlots.has(slot));
}

function restoreGeometryCompression(inputPath, outputPath, modelProfile) {
  if (modelProfile.hasDracoCompression) {
    runGltfTransform(["draco", inputPath, outputPath]);
    return;
  }

  copyFileSync(inputPath, outputPath);
}

function repairDanglingTextureReferences(inputPath, repairedPath) {
  const glb = readGlb(inputPath);
  const textures = glb.json.textures ?? [];
  const images = glb.json.images ?? [];
  const validTextureIndices = new Map();
  const validTextures = [];

  textures.forEach((texture, textureIndex) => {
    const imageIndex =
      texture.source ?? texture.extensions?.EXT_texture_webp?.source ?? texture.extensions?.KHR_texture_basisu?.source;
    if (!Number.isInteger(imageIndex) || !images[imageIndex]) {
      return;
    }
    validTextureIndices.set(textureIndex, validTextures.length);
    validTextures.push(texture);
  });

  if (validTextures.length === textures.length) {
    return inputPath;
  }

  glb.json.textures = validTextures;
  rewriteTextureInfoIndices(glb.json.materials, validTextureIndices);
  writeGlb(repairedPath, glb);
  return repairedPath;
}

function rewriteTextureInfoIndices(value, validTextureIndices) {
  if (!value || typeof value !== "object") {
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    if (key.endsWith("Texture") && child && typeof child === "object" && Number.isInteger(child.index)) {
      const remappedIndex = validTextureIndices.get(child.index);
      if (remappedIndex === undefined) {
        delete value[key];
        continue;
      }
      child.index = remappedIndex;
    }
    rewriteTextureInfoIndices(child, validTextureIndices);
  }
}

function inspectModelProfile(modelPath) {
  const { json } = readGlb(modelPath);
  const textureSlots = new Set();
  collectTextureSlots(json.materials, textureSlots);
  const images = json.images ?? [];
  return {
    hasDracoCompression: (json.extensionsUsed ?? []).includes("KHR_draco_mesh_compression"),
    hasWebpTextures: images.some((image) => image.mimeType === "image/webp"),
    isFullyCompressed: images.length > 0 && images.every((image) => image.mimeType === "image/ktx2"),
    textureSlots,
  };
}

function assertModelPayloadTarget(outputPaths) {
  const outputBytes = sumFileSizes(outputPaths) + sumNonGlbModelFileSizes(modelsRoot);
  if (outputBytes > maxModelPayloadBytes) {
    throw new Error(
      `Compressed model payload exceeds ${maxModelPayloadBytes} bytes: ${outputBytes} bytes. Sources were not replaced.`,
    );
  }
}

function assertCompressedTextures(modelPath, relativePath, folder) {
  const profile = inspectModelProfile(modelPath);
  if (profile.textureSlots.size > 0 && !profile.isFullyCompressed) {
    throw new Error(`Model still contains non-KTX2 material textures after conversion: ${relativePath}`);
  }
  const oversized = oversizedTextures(relativePath, readFileSync(modelPath), sharedTextureReader(folder));
  if (oversized.length > 0) throw new Error(oversized.join("\n"));
}

function collectTextureSlots(value, slots) {
  if (!value || typeof value !== "object") {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (key.endsWith("Texture") && child && typeof child === "object" && Number.isInteger(child.index)) {
      slots.add(key);
    }
    collectTextureSlots(child, slots);
  }
}

function readGlb(modelPath) {
  return parseGlb(readFileSync(modelPath));
}

function writeGlb(modelPath, glb) {
  writeFileSync(modelPath, encodeGlb(glb));
}

function runGltfTransform(args) {
  const result = spawnSync(gltfTransform, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.status === 0) {
    return;
  }
  throw new Error(`gltf-transform ${args[0]} failed:\n${result.stdout}${result.stderr}`);
}

function listModelPaths(requestedModel) {
  if (requestedModel) {
    const requestedPath = resolve(modelsRoot, requestedModel);
    if (
      (!isAbsolute(requestedModel) && !requestedPath.startsWith(`${modelsRoot}/`)) ||
      !requestedPath.endsWith(".glb") ||
      !existsSync(requestedPath)
    ) {
      throw new Error(`Unknown model path: ${requestedModel}`);
    }
    return [requestedPath];
  }

  const paths = [];
  visitDirectory(modelsRoot, paths);
  return paths.sort((left, right) => statSync(right).size - statSync(left).size);
}

function visitDirectory(directory, paths) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      visitDirectory(entryPath, paths);
    } else if (entry.name.endsWith(".glb")) {
      paths.push(entryPath);
    }
  }
}

function readRequestedModel(args) {
  const onlyIndex = args.indexOf("--only");
  if (onlyIndex === -1) {
    return undefined;
  }
  if (!args[onlyIndex + 1]) {
    throw new Error("--only requires a public model path or an absolute review GLB path");
  }
  return args[onlyIndex + 1];
}

function payloadBytes(modelPaths) {
  const sharedTextures = [...new Set(modelPaths.map((modelPath) => join(dirname(modelPath), sharedTexturesFolder)))]
    .filter((texturesPath) => existsSync(texturesPath))
    .flatMap((texturesPath) => readdirSync(texturesPath).map((file) => join(texturesPath, file)));
  return sumFileSizes([...modelPaths, ...sharedTextures]);
}

function sumFileSizes(paths) {
  return paths.reduce((sum, path) => sum + statSync(path).size, 0);
}

function sumNonGlbModelFileSizes(directory) {
  let totalBytes = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      totalBytes += sumNonGlbModelFileSizes(entryPath);
    } else if (!entry.name.endsWith(".glb")) {
      totalBytes += statSync(entryPath).size;
    }
  }
  return totalBytes;
}

function requireTool(path, message) {
  if (!existsSync(path)) {
    throw new Error(message);
  }
}

function requireCommand(command, message) {
  const result = spawnSync(command, ["--version"], { stdio: "ignore" });
  if (result.status !== 0) {
    throw new Error(message);
  }
}
