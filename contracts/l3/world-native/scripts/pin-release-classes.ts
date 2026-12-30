import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hash } from "starknet";
import { environments, shardInputs, type Environment } from "../../../../deploy/first/settings";
import { NATIVE_RELEASES, RELEASE_NAMES, type ReleaseName } from "../../../../deploy/release/native-release";
import { differingClasses } from "../../../../deploy/release/release-pins";
import { readHerald } from "../../../../packages/core/src/sync/herald-routes";

export type ReleasePin = { release: number; logic: Record<string, string> };
export type ReleasePins = Record<ReleaseName, ReleasePin>;
export type Registrations = readonly { environment: string; releases: readonly number[] | null }[];

const REPIN = "bun contracts/l3/world-native/scripts/pin-release-classes.ts --write";

export function repinnedRelease(
  name: ReleaseName,
  built: ReleasePin,
  pinned: ReleasePin,
  write: boolean,
  registrations: Registrations,
): ReleasePin {
  const changed = differingClasses(built.logic, pinned.logic);
  if (built.release < pinned.release)
    throw new Error(`The ${name} release ${built.release} is older than the pinned release ${pinned.release}`);
  if (built.release === pinned.release && changed.length > 0) {
    const differ = `The ${name} logic classes ${changed.join(", ")} differ from release ${pinned.release}'s pin`;
    const reopen = `open the next free releases in deploy/release/native-release.ts, then repin (${REPIN})`;
    if (!write)
      throw new Error(
        `${differ}: repin (${REPIN}), which repins release ${pinned.release} while no environment's shard has registered it, and asks for a new one once one has.`,
      );
    const unread = registrations.find(({ releases }) => releases === null);
    if (unread)
      throw new Error(
        `${differ}, and ${unread.environment}'s Herald manifest could not be read to tell whether its shard registered it: ${reopen}.`,
      );
    const registered = registrations.find(({ releases }) => releases!.includes(pinned.release));
    if (registered)
      throw new Error(
        `${differ}, and ${registered.environment}'s shard registered release ${pinned.release}, so it refuses other classes under that id: ${reopen}.`,
      );
    return built;
  }
  if (built.release !== pinned.release && !write)
    throw new Error(
      `The ${name} release ${built.release} is not pinned (the pin holds release ${pinned.release}): ${REPIN}`,
    );
  return built;
}

export function assertNoBuildPath(classes: Record<string, string>, checkout: string): void {
  const carried = Object.entries(classes).flatMap(([name, text]) =>
    [...new Set(text.match(/\{closure@[^}]*\}/g) ?? [])]
      .filter((closure) => closure.includes(checkout))
      .map((closure) => `${name}: ${closure.replace(checkout, "")}`),
  );
  if (carried.length > 0)
    throw new Error(
      `A closure the compiler keeps is named by its file's absolute path, so its class hash changes with the checkout's directory; write it as a match or a named function: ${carried.join("; ")}`,
    );
}

function builtRelease(name: ReleaseName): ReleasePin {
  const { artifacts, release } = NATIVE_RELEASES[name];
  const target = new URL(`../${artifacts}/`, import.meta.url);
  const classes = Object.fromEntries(
    readdirSync(target)
      .filter((file) => file.endsWith(".contract_class.json"))
      .map((file) => [file, readFileSync(new URL(file, target), "utf8")]),
  );
  assertNoBuildPath(classes, fileURLToPath(new URL("../../../../", import.meta.url)));
  const schema = JSON.parse(readFileSync(new URL("../schema/schema.json", import.meta.url), "utf8")) as {
    logicClasses: { name: string; contract: string }[];
  };
  return {
    release,
    logic: Object.fromEntries(
      schema.logicClasses.map(({ name, contract }) => [
        name,
        hash.computeSierraContractClassHash(JSON.parse(classes[`world_native_${contract}.contract_class.json`])),
      ]),
    ),
  };
}

async function readRegistrations(): Promise<Registrations> {
  return Promise.all(
    (Object.keys(environments) as Environment[]).map(async (environment) => {
      try {
        const { releases } = await readHerald(shardInputs(environments[environment]).public_herald_url, "manifest", {});
        return { environment, releases: releases ? Object.keys(releases).map(Number) : null };
      } catch {
        return { environment, releases: null };
      }
    }),
  );
}

if (import.meta.main) {
  const pin = new URL("../release-classes.json", import.meta.url);
  const write = process.argv.includes("--write");
  const registrations = write ? await readRegistrations() : [];
  const pinned = JSON.parse(readFileSync(pin, "utf8")) as ReleasePins;
  const releases = Object.fromEntries(
    RELEASE_NAMES.map((name) => [name, repinnedRelease(name, builtRelease(name), pinned[name], write, registrations)]),
  );
  console.log(JSON.stringify(releases));
  if (write) writeFileSync(pin, `${JSON.stringify(releases, null, 2)}\n`);
}
