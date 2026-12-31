import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

/** Where Android reads the statements by which a site vouches for an app (Digital Asset Links). */
export const ASSET_LINKS_FILE = ".well-known/assetlinks.json";

export const ANDROID_APP_MANIFEST = new URL("../../android/twa-manifest.json", import.meta.url);

/** A signing certificate's SHA-256 as keytool and Play Console print it. */
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

type AndroidAppManifest = {
  distributions: Record<"direct" | "play", { packageId: string; fingerprints: string[] }>;
};

export const assetLinksStatements = ({ distributions }: AndroidAppManifest): string | null => {
  const statements = Object.values(distributions).flatMap(({ packageId, fingerprints }) => {
    if (!Array.isArray(fingerprints) || fingerprints.some((key) => typeof key !== "string" || !FINGERPRINT.test(key))) {
      throw new Error(`${packageId} fingerprints are not SHA-256`);
    }
    if (!fingerprints.length) return [];
    return [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: { namespace: "android_app", package_name: packageId, sha256_cert_fingerprints: fingerprints },
      },
    ];
  });
  return statements.length ? `${JSON.stringify(statements, null, 2)}\n` : null;
};

export const readAndroidAppManifest = (manifest: URL): AndroidAppManifest => JSON.parse(readFileSync(manifest, "utf8"));

/** Writes the site's statement list for the Android app into the build, once its manifest names its keys. */
export function assetLinks(manifest = ANDROID_APP_MANIFEST): Plugin {
  return {
    name: "asset-links",
    apply: "build",
    generateBundle() {
      const statements = assetLinksStatements(readAndroidAppManifest(manifest));
      if (statements) this.emitFile({ type: "asset", fileName: ASSET_LINKS_FILE, source: statements });
    },
  };
}
