import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readClassArtifact } from "../../config/deployer/clean/shared/declare";
import type { NativeReleaseFacts, ShippedReleases } from "../../config/deployer/clean/world/native/types";
import { schemaIdentity, type NativeSchema } from "../../contracts/l3/world-native/codec/schema";
import {
  NATIVE_RELEASES,
  PLAYER_ACCOUNT_ARTIFACT,
  RELEASE_NAMES,
  VERIFIER_ARTIFACT,
  type ReleaseName,
} from "./native-release";
import { assertPinnedRelease, committedPin } from "./release-pins";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const WORLD = resolve(ROOT, "contracts/l3/world-native");

function classHash(base: string): string {
  return readClassArtifact(`${base}.contract_class.json`, `${base}.compiled_contract_class.json`).classHash;
}

function readSchema(): NativeSchema {
  const schema = JSON.parse(readFileSync(resolve(WORLD, "schema/schema.json"), "utf8")) as NativeSchema;
  if (schemaIdentity(schema) !== schema.identity) throw new Error("Native schema identity mismatch");
  return schema;
}

function releaseFacts(name: ReleaseName, schema: NativeSchema): NativeReleaseFacts {
  const { family, release, artifacts } = NATIVE_RELEASES[name];
  const worldClass = (contract: string) => classHash(resolve(WORLD, artifacts, `world_native_${contract}`));
  const facts = {
    family,
    releaseId: release,
    migrationClassHash: "0x0",
    schema: schema.identity,
    classes: {
      games: worldClass("Games"),
      logic: Object.fromEntries(schema.logicClasses.map(({ name, contract }) => [name, worldClass(contract)])),
      account: classHash(resolve(ROOT, PLAYER_ACCOUNT_ARTIFACT)),
      verifier: classHash(resolve(ROOT, VERIFIER_ARTIFACT)),
    },
  };
  assertPinnedRelease(name, facts, committedPin(name));
  return facts;
}

function shippedReleases(): ShippedReleases {
  const schema = readSchema();
  return { releases: RELEASE_NAMES.map((name) => releaseFacts(name, schema)) };
}

console.log(JSON.stringify(shippedReleases(), null, 2));
