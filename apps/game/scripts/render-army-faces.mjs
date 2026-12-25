import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

import { armyFaceSourcesSha256 } from "./army-face-hash.mjs";
import { runProof } from "./prove-run.mjs";

const RENDERED_PIXELS = 1024;
const SHIPPED_PIXELS = 256;
const game = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestFile = resolve(game, "asset-sources/army-faces.json");
const meaningsFile = resolve(game, "asset-sources/facets/semantic-map.json");

const [baseUrl = "https://127.0.0.1:4193", evidence = ".context/army-faces"] = process.argv.slice(2);

async function openStudio(pixels) {
  const { namedArmyFaces, openArmyFaceStudio } = await import(
    new URL("/src/ui/features/debug/kit-lab/render-army-face.ts", location.origin).href
  );
  window.__armyFace = await openArmyFaceStudio(pixels);
  return namedArmyFaces();
}

async function shippedPicture(dataUrl) {
  return sharp(Buffer.from(dataUrl.split(",")[1], "base64"))
    .resize(SHIPPED_PIXELS, SHIPPED_PIXELS)
    .webp({ quality: 82, alphaQuality: 90, effort: 6 })
    .toBuffer();
}

const LOOK_PIXELS = 64;
const ROUNDING = 4;

const lookOf = (picture) =>
  sharp(picture).flatten({ background: "#808080" }).resize(LOOK_PIXELS, LOOK_PIXELS).raw().toBuffer();

async function looksTheSame(before, after) {
  const [was, is] = await Promise.all([lookOf(before), lookOf(after)]);
  return was.every((value, at) => Math.abs(value - is[at]) <= ROUNDING);
}

async function standingOrNew(file, drawn) {
  if (!existsSync(file)) return drawn;
  const standing = readFileSync(file);
  return (await looksTheSame(standing, drawn)) ? standing : drawn;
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
    const faces = await b.evaluate(`(${openStudio.toString()})(${RENDERED_PIXELS})`);
    const manifest = {};
    for (const { name, sources } of faces) {
      const file = resolve(game, `public/images/armies/${name}.webp`);
      const drawn = await shippedPicture(await b.evaluate(`window.__armyFace(${JSON.stringify(name)})`));
      const picture = await standingOrNew(file, drawn);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, picture);
      manifest[name] = {
        sources,
        sourcesSha256: armyFaceSourcesSha256(sources, game),
        imageSha256: createHash("sha256").update(picture).digest("hex"),
      };
      records.push({ name, ready: true, presses: [] });
    }
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    writeMeanings(faces);
  },
);
