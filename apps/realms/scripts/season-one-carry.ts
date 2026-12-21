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
} as const;
const GLORY_SCALE = 10n;
const SENT_AT_ONCE = 8;
const PASSES = 3;
const CARRY_CHAIN = BigInt(shortString.encodeShortString("REALMS"));
const CARRY_ORIGIN = "https://play.realms.party";
const CHECKED_FACTOR = { glory: 10n, fragments: 1n } as const;
const SKIPPED = {
  glory: { accounts: 1, total: 18_927_756_590n },
  fragments: { accounts: 7, total: 955n },
} as const;
const USAGE = [
  "bun scripts/season-one-carry.ts plan <accounts.jsonl> <origin> <plan.json>",
  "bun scripts/season-one-carry.ts check <archive directory> <plan.json>",
  "OPERATOR_TOKEN=<token> bun scripts/season-one-carry.ts send <archive directory> <plan.json>",
].join("\n");

export interface KeptAccount {
  realms_id: string | null;
  glory_raw: string;
  fragments: number;
  starknet_bunker: { grant: { realms_id: string } | null } | null;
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
  isGrantOfAnother: boolean;
  creditId: string | null;
  address: bigint;
  glory: bigint;
  fragments: bigint;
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

interface ReadRequest {
  at: string;
  realmsId: bigint;
  creditId: string | null;
  amount: bigint;
}

type CarryKind = keyof typeof CARRY_PATHS;

export const seasonOneCarryPlan = (accounts: readonly KeptAccount[], shard: DirectoryShard): CarryRequest[] => {
  if (!isPermanentChain(shard.chainId)) throw new Error(`${shard.chainId} is not a permanent chain`);
  const gameId = seasonGameOf(shard.games);
  return accounts.flatMap((account) => {
    const realmsId = realmsIdOf(account);
    return realmsId === null ? [] : carriesOf(account, realmsId, shard.chainId, gameId);
  });
};

const realmsIdOf = ({ realms_id, starknet_bunker }: KeptAccount): string | null =>
  realms_id ?? starknet_bunker?.grant?.realms_id ?? null;

const seasonGameOf = (games: DirectoryShard["games"]): number => {
  const seasons = games.filter((game) => isSeasonGame(game.name));
  const [season] = seasons;
  if (!season || seasons.length !== 1) throw new Error(`the chain lists ${seasons.length} Season games, not one`);
  return season.game_id;
};

const carriesOf = (account: KeptAccount, realmsId: string, chainId: string, gameId: number): CarryRequest[] =>
  seasonOneCarries({
    chainId,
    gameId,
    realmsId,
    glory: (BigInt(account.glory_raw) * GLORY_SCALE).toString(),
    fragments: account.fragments,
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
const countOf = (value: unknown): bigint => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("not a count");
  return BigInt(value);
};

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

const readAccount = (row: Record<string, unknown>, at: string): ArchivedAccount => {
  const bunker = row.starknet_bunker as { grant: { realms_id: unknown } | null } | null;
  const granted = bunker === null || bunker.grant === null ? null : bunker.grant.realms_id;
  const linked = row.realms_id === null ? granted : row.realms_id;
  const realmsId = linked === null ? null : idOf(linked);
  return {
    at,
    realmsId,
    isGrantOfAnother: granted !== null && idOf(granted) !== realmsId,
    creditId: linked === null ? null : `season-1-carry:fragments:${String(linked).toLowerCase()}`,
    address: idOf(row.season_one_address),
    glory: amountOf(row.glory_raw),
    fragments: countOf(row.fragments),
  };
};

const readArchive = (directory: string): SeasonArchive => {
  const checksums = readChecksums(directory);
  const changedFiles: string[] = [];
  const readChecked = (file: string) => {
    const bytes = readFileSync(join(directory, file));
    if (createHash("sha256").update(bytes).digest("hex") !== checksums.get(file)) changedFiles.push(file);
    return bytes.toString("utf8");
  };
  const accounts = readLines("accounts.jsonl", readChecked("accounts.jsonl"), readAccount);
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

const readRequests = (kind: CarryKind, requests: readonly CarryRequest[]): ReadRequest[] =>
  requests.flatMap(({ path, body }, index) => {
    if (path !== CARRY_PATHS[kind]) return [];
    const at = requestAt(index);
    return [
      readWithoutQuoting(at, () => ({
        at,
        realmsId: idOf(body.realmsId),
        creditId: kind === "fragments" ? String(body.id) : null,
        amount: kind === "fragments" ? countOf(body.amount) : amountOf(body.glory),
      })),
    ];
  });

const sum = (amounts: readonly bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);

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
      .filter(({ isGrantOfAnother }) => isGrantOfAnother)
      .map(({ at }) => ({ kind: "Bunker grant names another Realms id", at })),
    ...accounts
      .filter(({ address, glory }) => glory !== sum((realmsByOwner.get(address) ?? []).map((realm) => realm.glory)))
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

const requestDifference = (kind: CarryKind, account: ArchivedAccount, sent: readonly ReadRequest[]): string | null => {
  const [request, ...repeats] = sent;
  if (!request) return "missing";
  if (repeats.length > 0) return "listed twice";
  if (request.amount !== account[kind] * CHECKED_FACTOR[kind]) return "amount differs";
  return kind === "fragments" && request.creditId !== account.creditId ? "credit id differs" : null;
};

const checkKind = (kind: CarryKind, accounts: readonly ArchivedAccount[], requests: readonly ReadRequest[]) => {
  const holders = accounts.filter((account) => account[kind] > 0n);
  const skipped = holders.filter(({ realmsId }) => realmsId === null);
  const due = holders.filter(({ realmsId }) => realmsId !== null);
  const dueIds = new Set(due.map(({ realmsId }) => realmsId));
  const requestsById = groupBy(requests, ({ realmsId }) => realmsId);
  const skippedTotal = sum(skipped.map((account) => account[kind]));
  const isKnownSkip = skipped.length === SKIPPED[kind].accounts && skippedTotal === SKIPPED[kind].total;
  const differences: Difference[] = [
    ...due.flatMap((account) => {
      const sent = account.realmsId === null ? [] : (requestsById.get(account.realmsId) ?? []);
      const difference = requestDifference(kind, account, sent);
      return difference ? [{ kind: `${kind} ${difference}`, at: account.at }] : [];
    }),
    ...requests.filter(({ realmsId }) => !dueIds.has(realmsId)).map(({ at }) => ({ kind: `${kind} not due`, at })),
    ...(isKnownSkip
      ? []
      : [{ kind: `${kind} skipped accounts`, at: skipped.map(({ at }) => at).join(", ") || "none" }]),
  ];
  return {
    accounts: requests.length,
    total: sum(requests.map(({ amount }) => amount)),
    skipped: skipped.length,
    skippedTotal,
    differences,
  };
};

const gamesNamedBy = (requests: readonly CarryRequest[]) => [
  ...new Set(requests.filter(({ path }) => path !== CARRY_PATHS.glory).map(({ body }) => Number(body.gameId))),
];

export const checkPlan = (archiveDirectory: string, plan: CarryPlan) => {
  const archive = readArchive(archiveDirectory);
  const { differences: gloryDifferences, ...glory } = checkKind(
    "glory",
    archive.accounts,
    readRequests("glory", plan.requests),
  );
  const { differences: fragmentDifferences, ...fragments } = checkKind(
    "fragments",
    archive.accounts,
    readRequests("fragments", plan.requests),
  );
  const games = gamesNamedBy(plan.requests);
  const differences = [
    ...archiveDifferences(archive),
    ...targetDifferences(plan),
    ...gloryDifferences,
    ...fragmentDifferences,
    ...(games.length === 1 ? [] : [{ kind: `${games.length} games named, not one`, at: "plan" }]),
    ...(glory.total + glory.skippedTotal * CHECKED_FACTOR.glory === archive.boardGlory * CHECKED_FACTOR.glory
      ? []
      : [{ kind: "glory total differs from the board", at: "board.json" }]),
  ];
  return { summary: { glory, fragments, games, differences: differences.length }, differences };
};

const reportCheck = (archiveDirectory: string, plan: CarryPlan): boolean => {
  const { summary, differences } = checkPlan(archiveDirectory, plan);
  console.log(JSON.stringify(summary, (_, value) => (typeof value === "bigint" ? value.toString() : value)));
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
