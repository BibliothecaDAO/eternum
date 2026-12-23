import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "prettier";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const pictures = join(app, "public/images/kit");
const measuresFile = join(app, "src/three/constants/kit-set.json");

const [given] = process.argv.slice(2);
if (!given) throw new Error("Usage: node scripts/take-kit-set.mjs <folder with set.json and its pictures>");
const from = resolve(given);

const used = JSON.parse(readFileSync(measuresFile, "utf8"));
const drawn = JSON.parse(readFileSync(join(from, "set.json"), "utf8"));

const copies = Object.entries(used).flatMap(([piece, { files }]) => files.map((file) => ({ piece, file })));
const missing = [
  ...Object.keys(used).filter((piece) => !drawn[piece]),
  ...copies.filter(({ file }) => !existsSync(join(from, `${file}.webp`))).map(({ file }) => `${file}.webp`),
];
if (missing.length > 0) throw new Error(`The set lacks ${missing.join(", ")}`);

for (const { file } of copies) copyFileSync(join(from, `${file}.webp`), join(pictures, `${file}.webp`));
const taken = Object.fromEntries(Object.entries(used).map(([piece, held]) => [piece, { ...held, ...drawn[piece] }]));
writeFileSync(measuresFile, await format(JSON.stringify(taken), { parser: "json", printWidth: 120 }));
console.log(`Took ${copies.length} pictures of ${Object.keys(used).join(", ")}`);
