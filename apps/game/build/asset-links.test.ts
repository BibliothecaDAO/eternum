import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { afterEach, expect, it } from "vitest";
import androidManifest from "../../android/twa-manifest.json";
import { ASSET_LINKS_FILE, assetLinks } from "./asset-links";

const DIRECT_KEY = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0").toUpperCase()).join(":");
const PLAY_SIGNING_KEY = DIRECT_KEY.replace(/^00/, "FF");

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function builtStatements(direct: string[], play: string[]) {
  const root = await mkdtemp(join(tmpdir(), "asset-links-"));
  roots.push(root);
  const manifest = join(root, "twa-manifest.json");
  await writeFile(
    manifest,
    JSON.stringify({
      distributions: {
        direct: { ...androidManifest.distributions.direct, fingerprints: direct },
        play: { ...androidManifest.distributions.play, fingerprints: play },
      },
    }),
  );
  await writeFile(join(root, "index.html"), "<p>Realms</p>");
  await build({ root, logLevel: "silent", configFile: false, plugins: [assetLinks(pathToFileURL(manifest))] });
  const file = join(root, "dist", ASSET_LINKS_FILE);
  return existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null;
}

const statement = (packageName: string, keys: string[]) => ({
  relation: ["delegate_permission/common.handle_all_urls"],
  target: { namespace: "android_app", package_name: packageName, sha256_cert_fingerprints: keys },
});

it("vouches for each package only with its own certificates", async () => {
  const rotated = DIRECT_KEY.replace(/^00/, "AB");
  expect(await builtStatements([DIRECT_KEY, rotated], [PLAY_SIGNING_KEY])).toEqual([
    statement("party.realms.direct", [DIRECT_KEY, rotated]),
    statement("party.realms.play", [PLAY_SIGNING_KEY]),
  ]);
});

it("publishes each distribution independently", async () => {
  expect(await builtStatements([DIRECT_KEY], [])).toEqual([statement("party.realms.direct", [DIRECT_KEY])]);
  expect(await builtStatements([], [PLAY_SIGNING_KEY])).toEqual([statement("party.realms.play", [PLAY_SIGNING_KEY])]);
  expect(await builtStatements([], [])).toBeNull();
});

it("rejects malformed keys even alongside valid ones", async () => {
  await expect(builtStatements([DIRECT_KEY, "TODO"], [PLAY_SIGNING_KEY])).rejects.toThrow("party.realms.direct");
  await expect(builtStatements([DIRECT_KEY], [PLAY_SIGNING_KEY.toLowerCase()])).rejects.toThrow("party.realms.play");
  await expect(builtStatements([], [PLAY_SIGNING_KEY.replaceAll(":", "")])).rejects.toThrow("not SHA-256");
});
