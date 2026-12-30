import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Matrix4 } from "three";

import { createModelIO } from "../lib/model-io.mjs";
import { dropGeometryCompression } from "../lib/troop-paint.mjs";
import { thinPiece } from "./thin-piece.mjs";

const MODELS = fileURLToPath(new URL("../../public/models/", import.meta.url));
const COMPRESSOR = fileURLToPath(new URL("../compress-models.mjs", import.meta.url));
const PIECE_TRIANGLES = 600;
const EMBLEM = { node: "shield_logo", triangles: 100 };
const BEAST_TRIANGLES = 3_400;
const CARRIED_TRIANGLES = 450;
const SMALL_PIECE_TRIANGLES = 200;

const asked = process.argv.slice(2);
const io = await createModelIO();
for (const folder of ["troops", "frontier/stragglers", "frontier/rigged"]) {
  mkdirSync(resolve(MODELS, folder, "low"), { recursive: true });
  const files = readdirSync(resolve(MODELS, folder)).filter((file) => file.endsWith(".glb"));
  for (const file of files.filter((file) => asked.length === 0 || asked.includes(`${folder}/${file}`))) {
    const model = resolve(MODELS, folder, "low", file);
    await io.write(model, await lightFigure(folder, file));
    compress(model);
  }
}

async function lightFigure(folder, file) {
  const document = await io.read(resolve(MODELS, folder, file));
  dropGeometryCompression(document);
  const trianglesOf = folder === "frontier/rigged" ? beastTriangles : soldierTriangles;
  const pieces = document
    .getRoot()
    .listNodes()
    .flatMap((node) => (node.getMesh()?.listPrimitives() ?? []).map((piece) => [piece, trianglesOf(node, piece)]));
  for (const [piece, triangles] of pieces) await thinPiece(document, piece, triangles);
  standPiecesApart(document);
  dropUnusedValues(document);
  return document;
}

function soldierTriangles(node) {
  return node.getName() === EMBLEM.node ? EMBLEM.triangles : PIECE_TRIANGLES;
}

function beastTriangles(node, piece) {
  const allowed = node.getSkin() ? BEAST_TRIANGLES : CARRIED_TRIANGLES;
  const whole = node
    .getMesh()
    .listPrimitives()
    .reduce((sum, each) => sum + each.getIndices().getCount(), 0);
  return Math.max(SMALL_PIECE_TRIANGLES, Math.floor((allowed * piece.getIndices().getCount()) / whole));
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
