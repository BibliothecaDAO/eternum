import type { ShardManifest } from "@bibliothecadao/eternum/game-sync";
import { creditIdOf, firstAccountClassOn, playerAccountOn } from "@realms-world/identity/account";
import { rpcAt } from "../../../packages/value-ledger/src/rpc";
import { shortString } from "starknet";

const CARRIED_MODELS = ["AccountGlory", "AccountSkin", "FragmentCredit"] as const;
const MODEL_KEY = 3;
const ANY: string[] = [];
const ROW_VERSION = "0x1";
const EVENTS_PER_PAGE = 100;

type Row = { keys: bigint[]; values: bigint[] };

export interface CarriedRows {
  wonGlory(realmsId: string, amount: bigint): boolean;
  holdsSkin(realmsId: string, skin: number): boolean;
  wasCredited(realmsId: string, gameId: number, creditId: string, amount: bigint): boolean;
}

export const rowsOnChain = async (manifest: ShardManifest): Promise<CarriedRows> => {
  const rows = await readRows(manifest);
  const chain = { ...manifest, accountClassHash: firstAccountClassOn(manifest.chainId) };
  const accounts = new Map<string, bigint>();
  const accountOf = (realmsId: string) => {
    const account = accounts.get(realmsId) ?? BigInt(playerAccountOn(chain, realmsId));
    accounts.set(realmsId, account);
    return account;
  };
  const gloryWins = gloryWinsByAccount(rows.AccountGlory);
  return {
    wonGlory: (realmsId, amount) => gloryWins.get(accountOf(realmsId))?.has(amount) ?? false,
    holdsSkin: (realmsId, skin) => holdsRow(rows.AccountSkin, [accountOf(realmsId), BigInt(skin)], [1n]),
    wasCredited: (realmsId, gameId, creditId, amount) =>
      holdsRow(rows.FragmentCredit, [BigInt(gameId), creditIdOf(creditId)], [accountOf(realmsId), amount]),
  };
};

const holdsRow = (rows: readonly Row[], keys: readonly bigint[], values: readonly bigint[]) => {
  const wanted = [...keys, ...values].join();
  return rows.some((row) => [...row.keys, ...row.values].join() === wanted);
};

const gloryWinsByAccount = (rows: readonly Row[]): Map<bigint, Set<bigint>> => {
  const totals = new Map<bigint, bigint>();
  const wins = new Map<bigint, Set<bigint>>();
  for (const { keys, values } of rows) {
    const [account, total] = [keys[0]!, values[0]!];
    wins.set(account, (wins.get(account) ?? new Set()).add(total - (totals.get(account) ?? 0n)));
    totals.set(account, total);
  }
  return wins;
};

const readRows = async ({ chainId, rpcUrl, contracts }: ShardManifest) => {
  const provider = rpcAt(rpcUrl);
  if (BigInt(await provider.getChainId()) !== BigInt(chainId)) throw new Error(`the node does not serve ${chainId}`);
  const rows: Record<(typeof CARRIED_MODELS)[number], Row[]> = {
    AccountGlory: [],
    AccountSkin: [],
    FragmentCredit: [],
  };
  const names = new Map(CARRIED_MODELS.map((model) => [BigInt(shortString.encodeShortString(model)), model]));
  let token: string | undefined;
  do {
    const page = await provider.getEvents({
      address: contracts.games!,
      from_block: { block_number: 0 },
      to_block: "latest",
      keys: [ANY, ANY, [ROW_VERSION], CARRIED_MODELS.map(shortString.encodeShortString)],
      chunk_size: EVENTS_PER_PAGE,
      ...(token ? { continuation_token: token } : {}),
    });
    for (const { keys, data } of page.events) rows[names.get(BigInt(keys[MODEL_KEY]!))!].push(rowOf(data));
    token = page.continuation_token;
  } while (token);
  return rows;
};

const rowOf = (data: readonly string[]): Row => {
  const felts = data.map(BigInt);
  const keyCount = Number(felts[0]);
  return { keys: felts.slice(1, 1 + keyCount), values: felts.slice(2 + keyCount) };
};
