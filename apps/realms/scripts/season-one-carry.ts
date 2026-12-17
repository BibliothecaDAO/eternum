import { readFileSync, writeFileSync } from "node:fs";

import { isSeasonGame } from "@bibliothecadao/types";
import { seasonOneCarries } from "@realms-world/identity";
import { isPermanentChain } from "@realms-world/identity/account";

const CARRY_PATHS = {
  glory: "/api/operator/glory-carry",
  fragments: "/api/operator/credits/fragments",
  seal: "/api/operator/credits/direct-seal",
} as const;
const SENT_AT_ONCE = 8;
const PASSES = 3;
const USAGE = [
  "bun scripts/season-one-carry.ts plan <accounts.jsonl> <origin> <plan.json>",
  "OPERATOR_TOKEN=<token> bun scripts/season-one-carry.ts send <plan.json>",
].join("\n");

export interface KeptAccount {
  realms_id: string | null;
  glory_raw: string;
  fragments: number;
  seal_granted_at: number | null;
}

interface DirectoryShard {
  chainId: string;
  games: readonly { game_id: number; name: string }[];
}

interface CarryRequest {
  path: (typeof CARRY_PATHS)[keyof typeof CARRY_PATHS];
  body: Record<string, string | number>;
}

interface CarryPlan {
  origin: string;
  requests: readonly CarryRequest[];
}

export const seasonOneCarryPlan = (accounts: readonly KeptAccount[], shard: DirectoryShard): CarryRequest[] => {
  if (!isPermanentChain(shard.chainId)) throw new Error(`${shard.chainId} is not a permanent chain`);
  const gameId = seasonGameOf(shard.games);
  return accounts.flatMap((account) =>
    account.realms_id === null ? [] : carriesOf({ ...account, realms_id: account.realms_id }, shard.chainId, gameId),
  );
};

const seasonGameOf = (games: DirectoryShard["games"]): number => {
  const seasons = games.filter((game) => isSeasonGame(game.name));
  const [season] = seasons;
  if (!season || seasons.length !== 1) throw new Error(`the chain lists ${seasons.length} Season games, not one`);
  return season.game_id;
};

const carriesOf = (account: KeptAccount & { realms_id: string }, chainId: string, gameId: number): CarryRequest[] =>
  seasonOneCarries({
    chainId,
    gameId,
    realmsId: account.realms_id,
    glory: account.glory_raw,
    fragments: account.fragments,
    sealed: account.seal_granted_at !== null,
  }).map(({ kind, body }) => ({ path: CARRY_PATHS[kind], body }));

const totalsOf = (requests: readonly CarryRequest[]) => {
  const sent = (path: CarryRequest["path"]) => requests.filter((request) => request.path === path);
  const sum = (path: CarryRequest["path"], field: "glory" | "amount") =>
    sent(path).reduce((total, { body }) => total + BigInt(body[field] ?? 0), 0n);
  return {
    gloryCarries: sent(CARRY_PATHS.glory).length,
    gloryRaw: sum(CARRY_PATHS.glory, "glory").toString(),
    fragmentCredits: sent(CARRY_PATHS.fragments).length,
    fragments: sum(CARRY_PATHS.fragments, "amount").toString(),
    seals: sent(CARRY_PATHS.seal).length,
  };
};

const readDirectoryShard = async (origin: string): Promise<DirectoryShard> => {
  const response = await fetch(`${origin}/api/directory`);
  if (!response.ok) throw new Error(`${origin}/api/directory answered ${response.status}`);
  return ((await response.json()) as { shard: DirectoryShard }).shard;
};

const writePlan = async (accountsFile: string, origin: string, planFile: string) => {
  const accounts = readFileSync(accountsFile, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as KeptAccount);
  const requests = seasonOneCarryPlan(accounts, await readDirectoryShard(origin));
  writeFileSync(planFile, `${JSON.stringify({ origin, requests } satisfies CarryPlan)}\n`, { mode: 0o600 });
  console.log(JSON.stringify({ origin, accounts: accounts.length, ...totalsOf(requests) }));
};

const sendOne = async (origin: string, token: string, request: CarryRequest) => {
  const response = await fetch(`${origin}${request.path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(request.body),
  });
  return response.ok;
};

const sendPass = async (origin: string, token: string, requests: readonly CarryRequest[]) => {
  const failed: CarryRequest[] = [];
  for (let start = 0; start < requests.length; start += SENT_AT_ONCE) {
    const batch = requests.slice(start, start + SENT_AT_ONCE);
    const answers = await Promise.all(batch.map((request) => sendOne(origin, token, request)));
    failed.push(...batch.filter((_, index) => !answers[index]));
  }
  return failed;
};

const sendPlan = async (planFile: string, token: string) => {
  const { origin, requests } = JSON.parse(readFileSync(planFile, "utf8")) as CarryPlan;
  let left: readonly CarryRequest[] = requests;
  for (let pass = 0; pass < PASSES && left.length > 0; pass += 1) left = await sendPass(origin, token, left);
  writeFileSync(`${planFile}.failed`, `${JSON.stringify({ origin, requests: left } satisfies CarryPlan)}\n`, {
    mode: 0o600,
  });
  console.log(JSON.stringify({ sent: requests.length - left.length, failed: left.length }));
  return left.length === 0;
};

const main = async ([command, first, second, third, ...rest]: string[]) => {
  if (command === "plan" && first && second && third && rest.length === 0) return writePlan(first, second, third);
  const token = process.env.OPERATOR_TOKEN;
  if (command === "send" && first && !second && token) return (await sendPlan(first, token)) || process.exit(1);
  throw new Error(USAGE);
};

if (import.meta.main) await main(process.argv.slice(2));
