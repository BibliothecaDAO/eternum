import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const PLACES = ["about", "chat", "inbox", "season", "settings", "shop", "skins"];
const PICTURES = ["coins", "lords", "stone", ...PLACES.map((place) => `place-${place}`)];
const SMALL_RING = /^rank[a-z]+small-rest$/;
const SMALL_RING_PX = 292;

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const [taking, given] = process.argv.slice(2);
if (taking !== "shared" || !given)
  throw new Error("Usage: node scripts/take-kit-set.mjs shared <folder with the places and ranks>");
const from = resolve(given);

const inItsSize = (name, picture) =>
  SMALL_RING.test(name) ? sharp(picture).resize({ width: SMALL_RING_PX }).webp({ quality: 92 }).toBuffer() : picture;
const isDrawn = (name) => existsSync(join(from, `${name}.webp`));

const takePicture = async (name, into) => {
  const taken = join(into, `${name}.webp`);
  rmSync(taken, { force: true });
  writeFileSync(taken, await inItsSize(name, readFileSync(join(from, `${name}.webp`))));
};

const refuseGaps = (missing) => {
  if (missing.length > 0) throw new Error(`The set lacks ${missing.join(", ")}`);
};

const takeShared = async () => {
  const ranks = readdirSync(from)
    .filter((file) => !file.startsWith("ranknone"))
    .flatMap((file) => file.match(/^rank[a-z]+-rest(?=\.webp$)/)?.[0] ?? []);
  const files = [...PICTURES, ...ranks];
  refuseGaps(files.filter((name) => !isDrawn(name)));
  for (const file of files) await takePicture(file, join(app, "public/images/kit"));
  console.log(`Took ${files.length} shared pictures`);
};

await takeShared();
