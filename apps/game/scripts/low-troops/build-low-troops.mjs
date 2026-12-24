import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Matrix4 } from "three";

import { createModelIO } from "../lib/model-io.mjs";
import { thinPiece } from "./thin-piece.mjs";

const TROOPS = fileURLToPath(new URL("../../public/models/troops/", import.meta.url));
const COMPRESSOR = fileURLToPath(new URL("../compress-models.mjs", import.meta.url));
const LOW_TROOPS = ["knight-t1", "archer-t1", "paladin-t1"];
const PIECE_TRIANGLES = 600;
const EMBLEM = { node: "shield_logo", triangles: 100 };

const io = await createModelIO();
mkdirSync(resolve(TROOPS, "low"), { recursive: true });
for (const troop of LOW_TROOPS) {
  const model = resolve(TROOPS, "low", `${troop}.glb`);
  await io.write(model, await lightTroop(troop));
  compress(model);
}

async function lightTroop(troop) {
  const document = await io.read(resolve(TROOPS, `${troop}.glb`));
  dropGeometryCompression(document);
  for (const node of document.getRoot().listNodes()) {
    const triangles = node.getName() === EMBLEM.node ? EMBLEM.triangles : PIECE_TRIANGLES;
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) await thinPiece(document, primitive, triangles);
  }
  standPiecesApart(document);
  dropUnusedValues(document);
  return document;
}

function dropGeometryCompression(document) {
  for (const extension of document.getRoot().listExtensionsUsed())
    if (extension.extensionName === "KHR_draco_mesh_compression") extension.dispose();
}

function standPiecesApart(document) {
  for (const piece of document.getRoot().listNodes()) {
    if (!piece.getMesh()) continue;
    for (const carried of piece.listChildren()) {
      const place = new Matrix4().fromArray(piece.getMatrix()).multiply(new Matrix4().fromArray(carried.getMatrix()));
      piece.getParentNode().addChild(carried.setMatrix(place.toArray()));
    }
  }
}

function dropUnusedValues(document) {
  const root = document.getRoot();
  for (const accessor of root.listAccessors())
    if (accessor.listParents().every((parent) => parent === root)) accessor.dispose();
}

function compress(model) {
  const { status } = spawnSync(process.execPath, [COMPRESSOR, "--only", model], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (status !== 0) throw new Error(`Could not compress ${model}`);
}
