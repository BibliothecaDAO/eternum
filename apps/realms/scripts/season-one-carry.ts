import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { shortString } from "starknet";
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
const CARRY_CHAIN = BigInt(shortString.encodeShortString("REALMS"));
const CARRY_ORIGIN = "https://play.realms.party";
const SKIPPED_GLORY = 18_927_756_590n;
const USAGE = [
  "bun scripts/season-one-carry.ts plan <accounts.jsonl> <origin> <plan.json>",
  "bun scripts/season-one-carry.ts check <archive directory> <plan.json>",
  "OPERATOR_TOKEN=<token> bun scripts/season-one-carry.ts send <archive directory> <plan.json>",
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

interface Difference {
  kind: string;
  at: string;
}

interface ArchivedAccount {
  at: string;
  realmsId: bigint | null;
  address: bigint;
  glory: bigint;
}

interface ArchivedRealm {
  owner: bigint;
  glory: bigint;
}

interface SeasonArchive {
  changedFiles: readonly string[];
  accounts: readonly ArchivedAccount[];
  realms: readonly ArchivedRealm[];
  boardGlory: bigint;
}

interface GloryRequest {
  at: string;
  realmsId: bigint;
  glory: bigint;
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

const matchedNumber = (value: unknown, pattern: RegExp): bigint => {
  if (typeof value !== "string" || !pattern.test(value)) throw new Error("not a number");
  return BigInt(value);
};
const idOf = (value: unknown) => matchedNumber(value, /^0x[0-9a-f]+$/i);
const amountOf = (value: unknown) => matchedNumber(value, /^[0-9]+$/);

const readWithoutQuoting = <T>(at: string, read: () => T): T => {
  try {
    return read();
  } catch {
    throw new Error(`${at} cannot be read`);
  }
};

const readLines = <T>(file: string, text: string, read: (row: Record<string, unknown>, at: string) => T): T[] =>
  text
    .trim()
    .split("\n")
    .map((line, index) => {
      const at = `${file}:${index + 1}`;
      return readWithoutQuoting(at, () => read(JSON.parse(line) as Record<string, unknown>, at));
    });

const readChecksums = (directory: string): Map<string | undefined, string | undefined> =>
  new Map(
    readFileSync(join(directory, "SHA256SUMS"), "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split(/\s+/))
      .map(([sum, file]) => [file, sum]),
  );

const readArchive = (directory: string): SeasonArchive => {
  const checksums = readChecksums(directory);
  const changedFiles: string[] = [];
  const readChecked = (file: string) => {
    const bytes = readFileSync(join(directory, file));
    if (createHash("sha256").update(bytes).digest("hex") !== checksums.get(file)) changedFiles.push(file);
    return bytes.toString("utf8");
  };
  const accounts = readLines("accounts.jsonl", readChecked("accounts.jsonl"), (row, at) => ({
    at,
    realmsId: row.realms_id === null ? null : idOf(row.realms_id),
    address: idOf(row.season_one_address),
    glory: amountOf(row.glory_raw),
  }));
  const realms = readLines("realms.jsonl", readChecked("realms.jsonl"), (row) => ({
    owner: idOf(row.owner),
    glory: amountOf(row.glory_raw),
  }));
  const board = readChecked("board.json");
  const boardGlory = readWithoutQuoting("board.json", () =>
    amountOf((JSON.parse(board) as { glory_raw: unknown }).glory_raw),
  );
  return { changedFiles, accounts, realms, boardGlory };
};

const readPlan = (planFile: string): CarryPlan =>
  readWithoutQuoting("the plan", () => {
    const plan = JSON.parse(readFileSync(planFile, "utf8")) as CarryPlan;
    if (!Array.isArray(plan.requests)) throw new Error("no requests");
    return plan;
  });

const requestAt = (index: number) => `plan request ${index + 1}`;

const gloryRequestsOf = (requests: readonly CarryRequest[]): GloryRequest[] =>
  requests.flatMap(({ path, body }, index) => {
    if (path !== CARRY_PATHS.glory) return [];
    const at = requestAt(index);
    return [readWithoutQuoting(at, () => ({ at, realmsId: idOf(body.realmsId), glory: amountOf(body.glory) }))];
  });

const sumGlory = (rows: readonly { glory: bigint }[]) => rows.reduce((total, { glory }) => total + glory, 0n);

const groupBy = <T>(rows: readonly T[], keyOf: (row: T) => bigint | null): Map<bigint, T[]> => {
  const groups = new Map<bigint, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return groups;
};

const repeatsIn = (kind: string, groups: Map<bigint, { at: string }[]>): Difference[] =>
  [...groups.values()].flatMap(([, ...repeats]) => repeats.map(({ at }) => ({ kind, at })));

const archiveDifferences = ({ changedFiles, accounts, realms }: SeasonArchive): Difference[] => {
  const realmsByOwner = groupBy(realms, ({ owner }) => owner);
  return [
    ...changedFiles.map((at) => ({ kind: "archive file changed", at })),
    ...repeatsIn(
      "Realms id twice in the archive",
      groupBy(accounts, ({ realmsId }) => realmsId),
    ),
    ...repeatsIn(
      "address twice in the archive",
      groupBy(accounts, ({ address }) => address),
    ),
    ...accounts
      .filter(({ address, glory }) => glory !== sumGlory(realmsByOwner.get(address) ?? []))
      .map(({ at }) => ({ kind: "account differs from its Realms", at })),
  ];
};

const targetDifferences = ({ origin, requests }: CarryPlan): Difference[] => {
  const paths: readonly string[] = Object.values(CARRY_PATHS);
  return [
    ...(origin === CARRY_ORIGIN ? [] : [{ kind: "another origin", at: "plan" }]),
    ...requests.flatMap(({ path, body }, index) => {
      const at = requestAt(index);
      const chain = readWithoutQuoting(at, () => idOf(body.chainId));
      return [
        ...(paths.includes(path) ? [] : [{ kind: "unknown request path", at }]),
        ...(chain === CARRY_CHAIN ? [] : [{ kind: "another chain", at }]),
      ];
    }),
  ];
};

const gloryDifferences = (accounts: readonly ArchivedAccount[], requests: readonly GloryRequest[]): Difference[] => {
  const requestsById = groupBy(requests, ({ realmsId }) => realmsId);
  const dueIds = new Set(accounts.map(({ realmsId }) => realmsId));
  return [
    ...accounts.flatMap(({ at, realmsId, glory }) => {
      const sent = (realmsId !== null && requestsById.get(realmsId)) || [];
      if (sent.length === 0) return [{ kind: "account missing", at }];
      if (sent.length > 1) return [{ kind: "account listed twice", at }];
      return sent[0]?.glory === glory ? [] : [{ kind: "amount differs", at }];
    }),
    ...requests
      .filter(({ realmsId }) => !dueIds.has(realmsId))
      .map(({ at }) => ({ kind: "account with no Glory to carry", at })),
  ];
};

const totalDifferences = (skipped: readonly ArchivedAccount[], carried: bigint, boardGlory: bigint): Difference[] => {
  const skippedGlory = sumGlory(skipped);
  const isKnownSkip = skipped.length === 1 && skippedGlory === SKIPPED_GLORY;
  return [
    ...(isKnownSkip ? [] : [{ kind: "skipped accounts", at: skipped.map(({ at }) => at).join(", ") || "none" }]),
    ...(carried + skippedGlory === boardGlory ? [] : [{ kind: "total differs from the board", at: "board.json" }]),
  ];
};

export const checkPlan = (archiveDirectory: string, plan: CarryPlan) => {
  const archive = readArchive(archiveDirectory);
  const withGlory = archive.accounts.filter(({ glory }) => glory > 0n);
  const due = withGlory.filter(({ realmsId }) => realmsId !== null);
  const skipped = withGlory.filter(({ realmsId }) => realmsId === null);
  const requests = gloryRequestsOf(plan.requests);
  const carried = sumGlory(requests);
  const differences = [
    ...archiveDifferences(archive),
    ...targetDifferences(plan),
    ...gloryDifferences(due, requests),
    ...totalDifferences(skipped, carried, archive.boardGlory),
  ];
  const { fragmentCredits, seals } = totalsOf(plan.requests);
  return {
    summary: {
      carried: requests.length,
      gloryRaw: carried.toString(),
      skipped: skipped.length,
      skippedRaw: sumGlory(skipped).toString(),
      differences: differences.length,
      fragmentCredits,
      seals,
    },
    differences,
  };
};

const reportCheck = (archiveDirectory: string, plan: CarryPlan): boolean => {
  const { summary, differences } = checkPlan(archiveDirectory, plan);
  console.log(JSON.stringify(summary));
  for (const { kind, at } of differences) console.error(`${kind}: ${at}`);
  return differences.length === 0;
};

export const sendPlan = async (archiveDirectory: string, planFile: string, token: string): Promise<boolean> => {
  const plan = readPlan(planFile);
  if (!reportCheck(archiveDirectory, plan)) return false;
  const { origin, requests } = plan;
  let left: readonly CarryRequest[] = requests;
  for (let pass = 0; pass < PASSES && left.length > 0; pass += 1) left = await sendPass(origin, token, left);
  writeFileSync(`${planFile}.failed`, `${JSON.stringify({ failed: left })}\n`, { mode: 0o600 });
  console.log(JSON.stringify({ sent: requests.length - left.length, failed: left.length }));
  return left.length === 0;
};

const main = async ([command, first, second, third, ...rest]: string[]): Promise<boolean> => {
  if (command === "plan" && first && second && third && rest.length === 0) {
    await writePlan(first, second, third);
    return true;
  }
  const token = process.env.OPERATOR_TOKEN;
  if (command === "check" && first && second && !third) return reportCheck(first, readPlan(second));
  if (command === "send" && first && second && !third && token) return sendPlan(first, second, token);
  throw new Error(USAGE);
};

if (import.meta.main && !(await main(process.argv.slice(2)))) process.exit(1);
