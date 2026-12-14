import { NATIVE_RELEASES, RELEASE_NAMES } from "../../../../../deploy/release/native-release";
import { assertBalanceSince } from "./artifacts";
import { closingCommitsSince, git, RELEASE_LINE, requireFullHistory } from "./release-history";

const BALANCE = "contracts/l3/world-native/schema/balance.gen.ts";

function requireConsecutiveReleases(): void {
  const shipped = RELEASE_NAMES.map((name) => NATIVE_RELEASES[name].release);
  if (shipped.some((release, index) => release !== shipped[0]! + index))
    throw new Error(
      `${RELEASE_LINE} ships releases ${shipped.join(", ")}: every family takes the next id, in the table's order`,
    );
}

function balanceAt(commit: string): string {
  const balance = git("show", `${commit}:${BALANCE}`).match(/nativeBalanceIdentity = "([0-9a-f]+)"/)?.[1];
  if (!balance) throw new Error(`The balance numbers are unreadable at ${commit}.`);
  return balance;
}

requireFullHistory();
requireConsecutiveReleases();
for (const name of RELEASE_NAMES) {
  const { family, release: releaseId, since } = NATIVE_RELEASES[name];
  const releaseBalances = Object.fromEntries(
    Object.entries(closingCommitsSince(name)).map(([id, commit]) => [id, balanceAt(commit)]),
  );
  const releases = Object.fromEntries(
    Object.keys(releaseBalances).map((id) => [id, { schema: "", family, previous: 0 }]),
  );
  assertBalanceSince({ releaseId, family }, { native: { releaseBalances, releases } });
  console.log(JSON.stringify({ name, releaseId, since, releaseBalances }));
}
