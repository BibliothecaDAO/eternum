import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const STUDIO = ["render-army-face.ts", "picture-renderer.ts"].map((file) => `src/ui/features/debug/kit-lab/${file}`);

const sha256 = (...parts) => parts.reduce((hash, part) => hash.update(part), createHash("sha256")).digest("hex");

const inOneOrder = (values) => JSON.stringify(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));

export const armyFaceDrawnFrom = ({ dye, pose, files }, light, gameDir) =>
  sha256(
    dye,
    inOneOrder(pose),
    inOneOrder(light),
    ...[...files.map((file) => `public${file}`), ...STUDIO].map((file) => readFileSync(resolve(gameDir, file))),
  );

export const pictureSha256 = (file) => sha256(readFileSync(file));
