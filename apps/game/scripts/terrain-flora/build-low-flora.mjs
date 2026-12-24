import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Document } from "@gltf-transform/core";
import sharp from "sharp";

import { createModelIO } from "../lib/model-io.mjs";
import { farPicture, farShape, layAtlas } from "./far-picture.mjs";
import { lightShape } from "./light-shape.mjs";
import { LOOKS } from "./looks.mjs";

const VARIANTS = ["a", "b", "c"];
const SHIPPED = fileURLToPath(new URL("../../public/models/terrain-flora/", import.meta.url));
const COMPRESSOR = fileURLToPath(new URL("../compress-models.mjs", import.meta.url));

const io = await createModelIO();
const plants = (await Promise.all(Object.keys(LOOKS).map(readSpecies))).flat();
const model = resolve(process.argv[2] ?? SHIPPED, "low.glb");
await io.write(model, await lowFlora(plants));
compress(model);

async function readSpecies(species) {
  const nodes = (await io.read(resolve(SHIPPED, `${species}.glb`))).getRoot().listNodes();
  return VARIANTS.map((variant) => {
    const name = `${species}-${variant}`;
    const node = nodes.find((candidate) => candidate.getName() === name);
    if (!node) throw new Error(`${species}.glb holds no ${name}`);
    return { name, look: LOOKS[species], ...plantOf(node) };
  });
}

function plantOf(node) {
  const [primitive] = node.getMesh().listPrimitives();
  const [at, size] = [node.getTranslation(), node.getScale()];
  const read = (semantic) => {
    const values = primitive.getAttribute(semantic);
    return Array.from({ length: values.getCount() }, (_, index) => values.getElement(index, []));
  };
  return {
    positions: read("POSITION").map((point) => point.map((value, axis) => value * size[axis] + at[axis])),
    normals: read("NORMAL"),
    colours: read("COLOR_0"),
    bend: read("_WIND_BEND").flat(),
    foliage: read("_WIND_WEIGHT").flat(),
  };
}

async function lowFlora(plants) {
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene("low");
  const pictures = plants.map(farPicture);
  const atlas = layAtlas(
    pictures.map(({ pixels }) => pixels),
    Object.keys(LOOKS).length,
  );
  const picture = document
    .createTexture("far")
    .setMimeType("image/png")
    .setImage(await pngOf(atlas));
  const light = document.createMaterial("low-flora-light").setMetallicFactor(0).setRoughnessFactor(1);
  const far = document
    .createMaterial("low-flora-far")
    .setMetallicFactor(0)
    .setRoughnessFactor(1)
    .setBaseColorTexture(picture)
    .setAlphaMode("MASK")
    .setAlphaCutoff(0.5);
  const stand = (name, shape, material) => {
    const primitive = document.createPrimitive().setMaterial(material);
    const count = shape.positions.length;
    const add = (semantic, type, values) =>
      primitive.setAttribute(
        semantic,
        document.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer),
      );
    add("POSITION", "VEC3", shape.positions.flat());
    add("NORMAL", "VEC3", shape.normals.flat());
    add("COLOR_0", "VEC3", shape.colours.flat());
    add("_WIND_BEND", "SCALAR", shape.bend);
    add("_WIND_WEIGHT", "SCALAR", shape.foliage);
    add("_GLOW", "SCALAR", new Array(count).fill(0));
    if (shape.uvs) add("TEXCOORD_0", "VEC2", shape.uvs.flat());
    primitive.setIndices(
      document.createAccessor().setType("SCALAR").setArray(new Uint16Array(shape.indices)).setBuffer(buffer),
    );
    scene.addChild(document.createNode(name).setMesh(document.createMesh(name).addPrimitive(primitive)));
  };
  plants.forEach((plant, index) => {
    const near = lightShape(plant, plant.look);
    stand(`${plant.name}-light`, near, light);
    stand(`${plant.name}-far`, farShape(pictures[index].frame, atlas.tiles[index]), far);
    console.log(`${plant.name}: ${plant.positions.length / 3} triangles, light ${near.indices.length / 3}, far 8`);
  });
  return document;
}

function pngOf({ width, height, pixels }) {
  return sharp(pixels, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

function compress(path) {
  const { status } = spawnSync(process.execPath, [COMPRESSOR, "--only", path], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (status !== 0) throw new Error(`Could not compress ${path}`);
}
