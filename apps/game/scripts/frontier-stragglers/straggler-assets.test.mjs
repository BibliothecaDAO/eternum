import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { nonEmpty } from "../../src/testing/non-empty";
import { createModelIO } from "../lib/model-io.mjs";
import { STRAGGLER_DELIVERIES, STRAGGLER_FOLDER } from "./straggler-deliveries.mjs";
import { isOwnerCloth, paintPixel } from "./straggler-paint.mjs";

const modelPath = (file) => fileURLToPath(new URL(`../../public/models/${file}`, import.meta.url));

async function readRig(file) {
  const io = await createModelIO();
  const root = (await io.read(modelPath(file))).getRoot();
  return {
    bones: [...new Set(root.listSkins().flatMap((skin) => skin.listJoints().map((joint) => joint.getName())))].sort(),
    parts: root
      .listNodes()
      .filter((node) => node.getMesh())
      .map((node) => `${namedPartOf(node)} ${node.getMesh().getName()}`)
      .sort(),
    clips: root
      .listAnimations()
      .map((clip) => `${clip.getName()} ${clipSeconds(clip).toFixed(2)}s`)
      .sort(),
    vertices: root
      .listMeshes()
      .map((mesh) => `${mesh.getName()} ${mesh.listPrimitives().reduce(addPositions, 0)}`)
      .sort(),
    colourHashes: root
      .listTextures()
      .filter((texture) => texture.listParents().some((parent) => parent.getBaseColorTexture?.() === texture))
      .map((texture) => [texture.getName(), texture.getExtras().eternumContentHash]),
  };
}

function namedPartOf(node) {
  return node.getName() || namedPartOf(node.getParentNode());
}

function addPositions(sum, primitive) {
  return sum + primitive.getAttribute("POSITION").getCount();
}

function clipSeconds(clip) {
  return Math.max(...clip.listSamplers().map((sampler) => sampler.getInput().getMax([])[0]));
}

it("ships one straggler per catalogue row and nothing else in its folder", () => {
  const shipped = readdirSync(modelPath(STRAGGLER_FOLDER)).filter((name) => name.endsWith(".glb"));
  expect(shipped.map((name) => `${STRAGGLER_FOLDER}/${name}`).sort()).toEqual(
    STRAGGLER_DELIVERIES.map(({ file }) => file).sort(),
  );
});

for (const { troop, source, file } of nonEmpty(STRAGGLER_DELIVERIES)) {
  it(`${file} is ${source}'s rig and clips under a new paint (${troop})`, async () => {
    const [straggler, shippedTroop] = await Promise.all([readRig(file), readRig(source)]);
    expect(straggler.bones).toEqual(shippedTroop.bones);
    expect(straggler.parts).toEqual(shippedTroop.parts);
    expect(straggler.clips).toEqual(shippedTroop.clips);
    expect(straggler.vertices).toEqual(shippedTroop.vertices);
    const shippedHashes = new Map(shippedTroop.colourHashes);
    const repainted = straggler.colourHashes.filter(([name, hash]) => shippedHashes.get(name) !== hash);
    expect(repainted.map(([name]) => name)).toEqual(
      straggler.colourHashes.map(([name]) => name).filter((name) => name !== "shield_logo_placeholder"),
    );
  });
}

it("paints no colour the troop shader's owner cloth would dye", () => {
  const steps = Array.from({ length: 17 }, (_, index) => index / 16);
  const dyed = steps.flatMap((r) =>
    steps.flatMap((g) =>
      steps.flatMap((b) => {
        const painted = paintPixel([r, g, b]).map(srgbToLinear);
        return isOwnerCloth(painted) ? [[r, g, b]] : [];
      }),
    ),
  );
  expect(dyed).toEqual([]);
  expect(isOwnerCloth(srgbToLinear3([0.1, 0.25, 0.9]))).toBe(true);
});

function srgbToLinear(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function srgbToLinear3(rgb) {
  return rgb.map(srgbToLinear);
}
