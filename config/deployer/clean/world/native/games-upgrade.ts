import type { Account, RpcProvider } from "starknet";
import { NATIVE_RELEASES } from "../../../../../deploy/release/native-release";
import { waitForSuccess } from "../../shared/declare";
import type { NativeWorld } from "./types";

type GamesFacts = Record<string, string[]>;

const VIEWS = [
  "owner",
  "launcher",
  "ledger_operator",
  "authentication",
  "vrf_public_key",
  "l2_gas_bound",
  "next_game_id",
  "realm_catalogue",
];

export const canUpgradeInPlace = (local: NativeWorld): boolean =>
  local.previous?.world.entrypoints.includes("upgrade") ?? false;

export async function upgradeGames(
  local: NativeWorld,
  account: Account,
  from: string,
  submitted: (hash: string) => void,
): Promise<void> {
  const before = await readGamesFacts(local, account);
  console.error(JSON.stringify({ event: "games_upgrade_started", from, to: local.games.classHash, facts: before }));
  const result = await account.execute(
    { contractAddress: local.games.address, entrypoint: "upgrade", calldata: [local.games.classHash] },
    { tip: 0 },
  );
  submitted(result.transaction_hash);
  await waitForSuccess(account, result.transaction_hash);
  assertSameFacts(before, await readGamesFacts(local, account));
  console.error(JSON.stringify({ event: "games_upgrade_kept_every_fact", transaction: result.transaction_hash }));
}

async function readGamesFacts(local: NativeWorld, provider: Pick<RpcProvider, "callContract">): Promise<GamesFacts> {
  const read = async (entrypoint: string, ...calldata: string[]) => {
    const values = await provider.callContract(
      { contractAddress: local.games.address, entrypoint, calldata },
      "latest",
    );
    return [[entrypoint, ...calldata].join(" "), values.map((value) => `0x${BigInt(value).toString(16)}`)] as const;
  };
  const facts = await Promise.all(VIEWS.map((view) => read(view)));
  const releases = await Promise.all(
    Object.values(NATIVE_RELEASES).flatMap(({ family }) => [
      read("latest_release_of", String(family)),
      read("open_release_of", String(family)),
    ]),
  );
  const latest = [...new Set(releases.map(([, [release]]) => Number(release)))].filter((release) => release !== 0);
  const contents = await Promise.all(
    latest.flatMap((release) => [read("release", String(release)), read("release_classes", String(release))]),
  );
  return Object.fromEntries([...facts, ...releases, ...contents]);
}

function assertSameFacts(before: GamesFacts, after: GamesFacts): void {
  const changed = Object.keys(before).filter((fact) => before[fact]!.join() !== after[fact]?.join());
  if (changed.length > 0) throw new Error(`The Games upgrade changed what the contract holds: ${changed.join(", ")}`);
}
