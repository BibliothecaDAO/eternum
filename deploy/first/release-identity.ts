import { boxRead, nativeDocument } from "./box";
import { PublicError } from "./errors";
import { shell } from "./process";
import type { Target } from "./settings";
import type { PrivateStore } from "./private-store";
import { NATIVE_RELEASES, RELEASE_NAMES, type ReleaseName } from "../release/native-release";
import type { ShippedReleases } from "../../config/deployer/clean/world/native/types";
import pinned from "../../contracts/l3/world-native/release-classes.json";
import schema from "../../contracts/l3/world-native/schema/schema.json";
import type { ReleaseIdentity } from "../../apps/launch-service/src/operator-api";

/** Where the checkout's run leaves the identity for the export that publishes, beside the commit it was read for. */
const RELEASE_IDENTITY = "release-identity.json";

interface BoxRelease {
  releases: ReleaseIdentity[] | null;
  chainId: string | null;
}

/** Read in the checkout, which has git and the box's SSH alias, before the commit is exported and published. */
export async function recordReleaseIdentity(store: PrivateStore, target: Target, commit: string) {
  const releases = await verifiedReleaseIdentities(target);
  const chainId = (await nativeDocument(target))?.shard.chainId ?? null;
  store.write(RELEASE_IDENTITY, { commit, releases, chainId });
}

/** The identity recorded for exactly this commit; another commit's never stands in. */
export function readReleaseIdentity(store: PrivateStore, commit: string): BoxRelease {
  const recorded = store.read<{ commit: string } & BoxRelease>(RELEASE_IDENTITY);
  if (recorded?.commit !== commit)
    throw new PublicError(
      "No release identity was read for this commit; run pnpm run deploy:cloudflare from the checkout",
    );
  return { releases: recorded.releases, chainId: recorded.chainId };
}

/** What the box records of its last build, as far as the release goes. */
interface BoxBuild extends Partial<ShippedReleases> {
  commit: string;
}

async function verifiedReleaseIdentities(target: Target): Promise<ReleaseIdentity[] | null> {
  const build = await boxBuild(target);
  return build && RELEASE_NAMES.map((name) => verifiedReleaseIdentity(build, name));
}

function verifiedReleaseIdentity(build: BoxBuild, name: ReleaseName): ReleaseIdentity {
  const { release: releaseId, family } = NATIVE_RELEASES[name];
  const built = build.releases?.find((release) => release.family === family);
  if (built?.releaseId !== releaseId)
    throw new PublicError(
      `The box half built ${built ? `${name} release ${built.releaseId}` : `no ${name} release`}; this commit ships release ${releaseId}. Run the box half at this commit first.`,
    );
  const pins: Record<string, string> = pinned[name].logic;
  const differing = [
    ...(built.schema === schema.identity ? [] : ["schema"]),
    ...Object.keys({ ...built.classes.logic, ...pins }).filter(
      (logic) => !Bun.deepEquals(built.classes.logic[logic], pins[logic]),
    ),
  ];
  if (differing.length > 0)
    throw new PublicError(
      `The box half built ${build.commit.slice(0, 11)}, whose ${name} ${differing.join(", ")} differ from the ones this commit pins. Run the box half at this commit first.`,
    );
  return {
    releaseId,
    schema: built.schema,
    logic: built.classes.logic,
    migration: built.migrationClassHash,
  };
}

async function boxBuild(target: Target): Promise<BoxBuild | null> {
  const record = `${target.runDirectory}/release.json`;
  const output = await boxRead(target, `if [ -f ${shell(record)} ]; then cat ${shell(record)}; else echo null; fi`);
  return JSON.parse(output) as BoxBuild | null;
}
