import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { aspects } from "@bibliothecadao/types";
import sharp from "sharp";

import { normalizeMaster } from "../../../scripts/icons/normalize.mjs";
import { everyCastle } from "./every-castle.mjs";
import { runProof } from "./prove-run.mjs";
import { renderBuildingModel } from "./render-building-thumbnails.mjs";

const RENDERED_PIXELS = 1024;
const SHIPPED_PIXELS = 256;
const game = resolve(fileURLToPath(new URL("..", import.meta.url)));
const folder = resolve(game, "public/images/castles");
const [baseUrl = "https://127.0.0.1:4193", evidence = ".context/castle-pictures"] = process.argv.slice(2);

async function listCastles(everyCastle, aspectIds) {
  const source = (path) => import(new URL(`/src/${path}`, location.origin).href);
  const wardrobe = await source("three/cosmetics/realm-skins.ts");
  const { castleModelPath } = await source("three/launcher/castle-model.ts");
  const { castlePictureUrl } = await source("ui/design-system/icon-meaning.ts");
  return everyCastle(wardrobe, aspectIds).map(({ skin, ...castle }) => ({
    file: castlePictureUrl(skin, castle.rank),
    model: castleModelPath(castle),
  }));
}

async function shippedPicture(dataUrl) {
  return sharp(await normalizeMaster(Buffer.from(dataUrl.split(",")[1], "base64")))
    .resize(SHIPPED_PIXELS, SHIPPED_PIXELS)
    .webp({ quality: 82, alphaQuality: 90, effort: 6 })
    .toBuffer();
}

await runProof(
  { parent: resolve(evidence), name: "castle-pictures", baseUrl, where: ({ name }) => ({ name }) },
  async (b, _out, records) => {
    b.run("open", `${baseUrl}/lab/kit/words`, "--ignore-https-errors");
    const aspectIds = JSON.stringify(aspects.map(({ id }) => id));
    const castles = await b.evaluate(`(${listCastles.toString()})(${everyCastle.toString()}, ${aspectIds})`);
    mkdirSync(folder, { recursive: true });
    for (const { file, model } of castles) {
      const drawn = await b.evaluate(
        `(${renderBuildingModel.toString()})(${JSON.stringify(model)}, ${RENDERED_PIXELS})`,
      );
      writeFileSync(resolve(folder, basename(file)), await shippedPicture(drawn));
      records.push({ name: basename(file), ready: true, presses: [], model });
    }
    const wanted = new Set(castles.map(({ file }) => basename(file)));
    for (const file of readdirSync(folder)) if (!wanted.has(file)) rmSync(resolve(folder, file));
    b.run("open", "about:blank");
  },
);
