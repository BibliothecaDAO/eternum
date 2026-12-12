import { boxRead, nativeDocument } from "./box";
import { PublicError } from "./errors";
import { shell } from "./process";
import type { Target } from "./settings";
import type { PrivateStore } from "./private-store";
import { NATIVE_RELEASES } from "../release/native-release";
import pinned from "../../contracts/l3/world-native/release-classes.json";
import schema from "../../contracts/l3/world-native/schema/schema.json";
import type { ReleaseIdentity } from "../../apps/launch-service/src/operator-api";

/** Where the checkout's run leaves the identity for the export that publishes, beside the commit it was read for. */
const RELEASE_IDENTITY = "release-identity.json";

interface BoxRelease {
  release: ReleaseIdentity | null;
  chainId: string | null;
}

/** Read in the checkout, which has git and the box's SSH alias, before the commit is exported and published. */
export async function recordReleaseIdentity(store: PrivateStore, target: Target, commit: string) {
  const release = await verifiedReleaseIdentity(target);
  const chainId = (await nativeDocument(target))?.shard.chainId ?? null;
  store.write(RELEASE_IDENTITY, { commit, release, chainId });
}

/** The identity recorded for exactly this commit; another commit's never stands in. */
export function readReleaseIdentity(store: PrivateStore, commit: string): BoxRelease {
  const recorded = store.read<{ commit: string } & BoxRelease>(RELEASE_IDENTITY);
  if (recorded?.commit !== commit)
    throw new PublicError(
      "No release identity was read for this commit; run pnpm run deploy:cloudflare from the checkout",
    );
  return { release: recorded.release, chainId: recorded.chainId };
}

/** What the box records of its last build, as far as the release goes. */
interface BoxBuild {
  commit: string;
  releaseId: number;
  schema: string;
  migrationClassHash: string;
  classes: { logic: Record<string, string> };
}

/** This commit's release identity from the box's build, or null when the box has never built (a first deployment). */
async function verifiedReleaseIdentity(target: Target): Promise<ReleaseIdentity | null> {
  const build = await boxBuild(target);
  if (!build) return null;
  if (build.releaseId !== NATIVE_RELEASES.frontier.release)
    throw new PublicError(
      `The box half built release ${build.releaseId}; this commit ships release ${NATIVE_RELEASES.frontier.release}. Run the box half at this commit first.`,
    );
  const differing = [
    ...(build.schema === schema.identity ? [] : ["schema"]),
    ...Object.keys({ ...build.classes.logic, ...pinned.logic }).filter(
      (name) => !Bun.deepEquals(build.classes.logic[name], (pinned.logic as Record<string, string>)[name]),
    ),
  ];
  if (differing.length > 0)
    throw new PublicError(
      `The box half built ${build.commit.slice(0, 11)}, whose ${differing.join(", ")} differ from the ones this commit pins. Run the box half at this commit first.`,
    );
  return {
    releaseId: build.releaseId,
    schema: build.schema,
    logic: build.classes.logic,
    migration: build.migrationClassHash,
  };
}

async function boxBuild(target: Target): Promise<BoxBuild | null> {
  const record = `${target.runDirectory}/release.json`;
  const output = await boxRead(target, `if [ -f ${shell(record)} ]; then cat ${shell(record)}; else echo null; fi`);
  return JSON.parse(output) as BoxBuild | null;
}
