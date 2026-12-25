import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

import { armyFaceDrawnFrom, pictureSha256 } from "./army-face-hash.mjs";
import { runProof } from "./prove-run.mjs";

const RENDERED_PIXELS = 1024;
const SHIPPED_PIXELS = 256;
const game = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pictures = resolve(game, "public/images/armies");
const manifestFile = resolve(game, "asset-sources/army-faces.json");
const meaningsFile = resolve(game, "asset-sources/facets/semantic-map.json");

const [baseUrl = "https://127.0.0.1:4193", evidence = ".context/army-faces"] = process.argv.slice(2);

async function openStudio(pixels) {
  const kitLab = (file) => import(new URL(`/src/ui/features/debug/kit-lab/${file}`, location.origin).href);
  const { ARMY_FACE_LIGHT } = await kitLab("army-face-recipe.ts");
  const { namedArmyFaces, openArmyFaceStudio } = await kitLab("render-army-face.ts");
  window.__armyFace = await openArmyFaceStudio(pixels);
  return { faces: namedArmyFaces(), light: ARMY_FACE_LIGHT };
}

async function shippedPicture(dataUrl) {
  return sharp(Buffer.from(dataUrl.split(",")[1], "base64"))
    .resize(SHIPPED_PIXELS, SHIPPED_PIXELS)
    .webp({ quality: 82, alphaQuality: 90, effort: 6 })
    .toBuffer();
}

const isDrawnFrom = (file, drawnFrom, entry) =>
  existsSync(file) && entry?.drawnFrom === drawnFrom && entry.imageSha256 === pictureSha256(file);

function removeOtherPictures(faces) {
  const drawn = new Set(faces.map(({ name }) => `${name}.webp`));
  for (const file of readdirSync(pictures)) if (!drawn.has(file)) rmSync(resolve(pictures, file));
}

function writeMeanings(faces) {
  const meanings = JSON.parse(readFileSync(meaningsFile, "utf8"));
  const others = Object.entries(meanings).filter(([, entry]) => entry.army === undefined);
  const armies = faces.map(({ name, label }) => [`army-${name}`, { army: name, label, family: "Armies" }]);
  writeFileSync(meaningsFile, `${JSON.stringify(Object.fromEntries([...others, ...armies]), null, 2)}\n`);
}

await runProof(
  { parent: resolve(evidence), name: "army-faces", baseUrl, where: ({ name }) => ({ name }) },
  async (b, _out, records) => {
    b.run("open", `${baseUrl}/lab/kit/words`, "--ignore-https-errors");
    const { faces, light } = await b.evaluate(`(${openStudio.toString()})(${RENDERED_PIXELS})`);
    const standing = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : {};
    const manifest = {};
    mkdirSync(pictures, { recursive: true });
    for (const face of faces) {
      const { name, dye, files } = face;
      const file = resolve(pictures, `${name}.webp`);
      const drawnFrom = armyFaceDrawnFrom(face, light, game);
      const kept = isDrawnFrom(file, drawnFrom, standing[name]);
      if (!kept)
        writeFileSync(file, await shippedPicture(await b.evaluate(`window.__armyFace(${JSON.stringify(name)})`)));
      manifest[name] = { dye, files, drawnFrom, imageSha256: pictureSha256(file) };
      records.push({ name, kept, ready: true, presses: [] });
    }
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    writeMeanings(faces);
    removeOtherPictures(faces);
  },
);
