import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "prettier";
import sharp from "sharp";

const STATES = ["rest", "hover", "pressed", "chosen", "off", "mask"];
const ALWAYS_WORN = ["close"];
const PLACES = ["back", "chat", "quest", "season", "settings", "shop", "skins"];
const PICTURES = ["coins", ...PLACES.map((place) => `place-${place}`)];
const SIGN = "sign-rest";
const SMALL_RING = /^rank[a-z]+small-rest$/;
const SMALL_RING_PX = 292;

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOOKS = ["launcher", "match"];

const [taking, given] = process.argv.slice(2);
if (!given || ![...LOOKS, "shared"].includes(taking))
  throw new Error(
    "Usage: node scripts/take-kit-set.mjs launcher|match <folder with set.json, its pictures and its look.json>, or shared <folder with the signs, places and ranks>",
  );
const from = resolve(given);

const iconsFile = join(app, "asset-sources/facets/semantic-map.json");

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const write = async (file, value) =>
  writeFileSync(file, await format(JSON.stringify(value), { parser: "json", printWidth: 120 }));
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

const wornBy = ({ piece, tall, small, states = {} }) => [
  piece,
  tall?.piece,
  small?.piece,
  ...Object.values(states).map((state) => state.piece),
];

const takeLook = async (name) => {
  const pictures = join(app, "public/images/kit", name);
  const constants = join(app, "src/three/constants/kit", name);
  const lookFile = join(constants, "look.json");
  const drawnLook = join(from, "look.json");
  const look = read(existsSync(drawnLook) ? drawnLook : lookFile);
  const drawn = read(join(from, "set.json"));
  const shared = read(join(app, "src/three/constants/kit/look.json"));
  const faces = [shared, look].flatMap(({ surface, disc }) => [...Object.values(surface), ...Object.values(disc)]);
  const named = [...ALWAYS_WORN, ...faces.flatMap(wornBy).filter(Boolean)];
  const narrowOnes = named.map((piece) => `${piece}narrow`).filter((piece) => drawn[piece]);
  const worn = [...new Set([...named, ...narrowOnes])].toSorted();
  refuseGaps(worn.filter((piece) => !drawn[piece] || !isDrawn(`${piece}-rest`)));

  const taken = Object.fromEntries(
    worn.map((piece) => {
      const { face, ends, tips, nine } = drawn[piece];
      return [piece, { drawn: STATES.filter((state) => isDrawn(`${piece}-${state}`)), face, ends, tips, nine }];
    }),
  );
  const files = Object.entries(taken).flatMap(([piece, { drawn: states }]) =>
    states.map((state) => `${piece}-${state}`),
  );
  const kept = new Set(files.map((file) => `${file}.webp`));
  for (const file of files) await takePicture(file, pictures);
  for (const file of readdirSync(pictures)) if (!kept.has(file)) rmSync(join(pictures, file));
  await write(join(constants, "set.json"), taken);
  await write(lookFile, look);
  console.log(`Took ${files.length} pictures of the ${name}'s ${worn.join(", ")}`);
};

const takeShared = async () => {
  const orderSigns = Object.entries(read(iconsFile)).flatMap(([name, { orderId }]) =>
    orderId === undefined ? [] : [name],
  );
  const ranks = readdirSync(from).flatMap((file) => file.match(/^rank[a-z]+-rest(?=\.webp$)/)?.[0] ?? []);
  const files = [SIGN, ...orderSigns, ...PICTURES, ...ranks];
  refuseGaps(files.filter((name) => !isDrawn(name)));
  for (const file of files) await takePicture(file, join(app, "public/images/kit"));
  console.log(`Took ${files.length} pictures both looks share`);
};

await (taking === "shared" ? takeShared() : takeLook(taking));
