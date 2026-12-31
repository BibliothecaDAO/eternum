// What the email headers are drawn from, for scripts/build-email-art.mjs and for the check that the headers it wrote
// are not older than these files: the brand (src/brand.gen.json, written from the game's token file), this script with
// each email's painting and title, the two scripts that draw them, the paintings, the mark and the heading face.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const publicDir = new URL("../../../apps/game/public/", import.meta.url);
const brandFile = new URL("../src/brand.gen.json", import.meta.url);
export const BRAND = JSON.parse(await readFile(brandFile, "utf8"));

/** Each email's painting, where its crop sits (0 top, 1 bottom), and its title. */
export const ART = {
  "sign-in-code": { painting: "frontier-mist", focus: 0.55, title: "Your sign-in code" },
  "wallet-changed": { painting: "season-citadel", focus: 0.45, title: "Wallet changed" },
  "wallet-unlinked": { painting: "season-citadel", focus: 0.45, title: "Wallet unlinked" },
  "wallet-recovery": { painting: "season-citadel", focus: 0.45, title: "Recovery started" },
  "wallet-recovered": { painting: "season-citadel", focus: 0.45, title: "Recovery finished" },
  "backup-added": { painting: "season-citadel", focus: 0.45, title: "Backup added" },
  "backup-removed": { painting: "season-citadel", focus: 0.45, title: "Backup removed" },
  "backup-started": { painting: "season-citadel", focus: 0.45, title: "Backup taking over" },
  "frontier-back": { painting: "frontier-mist", focus: 0.35, title: "Frontier is back" },
};

export const paintingFile = (name) => new URL(`images/landscapes/${name}-1536.webp`, publicDir);
export const markFile = () => new URL(BRAND.marks.lettered.slice(1), publicDir);
export const headingFontFile = () => new URL("../assets/RealmsLetterpressSC-Regular.ttf", import.meta.url);

const SCRIPTS = ["email-art-inputs.mjs", "email-art-title.mjs", "build-email-art.mjs"].map(
  (file) => new URL(file, import.meta.url),
);
const PAINTINGS = [...new Set(Object.values(ART).map((art) => art.painting))].map(paintingFile);

/** One digest of every file the headers are drawn from and by, each hashed whole; the version of sharp is left out. */
export const inputsDigest = async () => {
  const hash = createHash("sha256");
  for (const file of [brandFile, ...SCRIPTS, ...PAINTINGS, markFile(), headingFontFile()]) {
    hash.update(await readFile(file));
  }
  return hash.digest("hex");
};
