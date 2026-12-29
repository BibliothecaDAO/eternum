import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CLIP_TROOP_MODELS, TROOP_CLIPS } from "../../src/three/characters/clip-troops/clip-troop-models.ts";
import { stillChannels } from "../shipped-model-rules.mjs";
import { createModelIO } from "../lib/model-io.mjs";
import { dropGeometryCompression } from "../lib/troop-paint.mjs";
import { keepOnly, thinPiece } from "./thin-piece.mjs";
import { visiblePieces } from "./visible.mjs";

const MODELS = fileURLToPath(new URL("../../public/models/", import.meta.url));
const io = await createModelIO();
const scratch = mkdtempSync(join(tmpdir(), "portraits-"));
try {
  for (const model of Object.values(CLIP_TROOP_MODELS)) await build(model);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
async function build(model) {
  const pose = portraitOf(model);
  const doc = await io.read(resolve(MODELS, model.file));
  const root = doc.getRoot();
  dropGeometryCompression(doc);
  for (const clip of root.listAnimations()) if (clip.getName() !== TROOP_CLIPS.rest) clip.dispose();
  for (const channel of stillChannels(doc)) channel.dispose();
  for (const node of root.listNodes()) {
    if (["helmet", "sword", model.mount].includes(node.getName())) node.setMesh(null).setSkin(null);
  }
  const parts = await visiblePieces(await io.writeBinary(doc), pose);
  const pieces = parts.map(({ meshes, primitives, keep }) => {
    const mesh = root.listMeshes()[meshes];
    const piece = mesh.listPrimitives()[primitives];
    const indices = piece.getIndices().getArray();
    const seen = new Set();
    for (const i of keep) for (let j = i; j < i + 3; j++) seen.add(indices[j]);
    const cut = [];
    for (let i = 0; i < indices.length; i += 3) {
      if (seen.has(indices[i]) || seen.has(indices[i + 1]) || seen.has(indices[i + 2]))
        cut.push(indices[i], indices[i + 1], indices[i + 2]);
    }
    const name = mesh
      .listParents()
      .find((parent) => parent.propertyType === "Node")
      .getName();
    return { name, piece, cut };
  });
  for (const { piece, cut, name } of pieces) {
    if (!cut.length) {
      const mesh = piece.listParents().find((parent) => parent.propertyType === "Mesh");
      piece.dispose();
      if (!mesh.listPrimitives().length) mesh.dispose();
      continue;
    }
    const limit =
      name === "shield_logo" ? 150 : name.toLowerCase() === "hood" ? 3800 : piece.getAttribute("JOINTS_0") ? 3000 : 600;
    keepOnly(doc, piece, cut);
    await thinPiece(doc, piece, limit);
    console.log(model.file, name, cut.length / 3, piece.getIndices().getCount() / 3);
  }
  const file = resolve(MODELS, pose.file);
  mkdirSync(dirname(file), { recursive: true });
  const source = join(scratch, "source.glb");
  const pruned = join(scratch, "pruned.glb");
  await io.write(source, doc);
  execFileSync("gltf-transform", ["prune", source, pruned]);
  execFileSync("gltf-transform", ["meshopt", pruned, file, "--level", "medium"]);
}
function portraitOf(model) {
  return {
    file: model.file.replace(/([^/]+)$/, "portraits/$1"),
    scale: model.worldScale * (model.mount ? 292 : 242),
    y: model.mount ? -182 : -140,
    yaw: model.mount ? 0.55 : 0.12,
  };
}
