import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { shortString } from "starknet";
import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import type { ShardManifest } from "@bibliothecadao/eternum/game-sync";
import { isSeasonGame } from "@bibliothecadao/types";
import { eternalCarries, fragmentsCarries } from "@realms-world/identity";
import { isPermanentChain } from "@realms-world/identity/account";

import { rowsOnChain, type CarriedRows } from "./season-one-carry-rows";

const CARRY_PATHS = {
  glory: "/api/operator/glory-carry",
  fragments: "/api/operator/credits/fragments",
  skin: "/api/operator/skin-grant",
} as const;
const PARTS = { eternal: ["glory", "skin"], fragments: ["fragments"] } as const satisfies Record<
  string,
  readonly (keyof typeof CARRY_PATHS)[]
>;
const SENT_AT_ONCE = 8;
const PASSES = 3;
const ACCOUNT_DELETED = "410 account_deleted";
const CARRY_CHAIN = BigInt(shortString.encodeShortString("REALMS"));
const CARRY_ORIGIN = "https://play.realms.party";
const CARRIED_GLORY = 40_933_072_243_410n;
const SKIPPED = {
  glory: { accounts: 1, total: 18_927_756_590n },
  fragments: { accounts: 7, total: 955n },
} as const;
const BUNKER_HOLDERS_WITHOUT_ID = 4;
const DEVCON_HOLDERS = { golden: 9, regular: 116 } as const;
const {
  SEASON_ONE_REALM_SKIN: SEASON_ONE,
  DEVCON_REALM_SKIN: DEVCON,
  GOLDEN_DEVCON_REALM_SKIN: GOLDEN_DEVCON,
  STARKNET_REALM_SKIN: BUNKER,
} = REALM_SKIN_FAMILIES;
const CARRIED_SKINS = [SEASON_ONE, DEVCON, GOLDEN_DEVCON, BUNKER] as const;
const KEPT = "<Season 1 archive> <Season 0 archive> <Devcon list>";
const USAGE = [
  `bun scripts/season-one-carry.ts plan ${KEPT} <eternal|fragments> <origin> <plan.json>`,
  `bun scripts/season-one-carry.ts check ${KEPT} <plan.json>`,
  `bun scripts/season-one-carry.ts check-glory ${KEPT}`,
  `OPERATOR_TOKEN=<token> bun scripts/season-one-carry.ts send ${KEPT} <plan.json>`,
  `bun scripts/season-one-carry.ts read-back ${KEPT} <plan.json>`,
].join("\n");

export interface KeptAccount {
  realms_id: string | null;
  season_one_address: string;
  glory_raw: string;
  fragments: number;
  seal_granted_at: number | null;
  starknet_bunker: { grant: { realms_id: string } | null } | null;
}

export interface SeasonZeroAccount {
  realms_id: string | null;
  season_zero_address: string;
}

export interface DevconList {
  golden: readonly string[];
  regular: readonly string[];
}

export interface KeptSeasons {
  seasonOne: readonly KeptAccount[];
  seasonZero: readonly SeasonZeroAccount[];
  devcon: DevconList;
}

export interface KeptFiles {
  seasonOne: string;
  seasonZero: string;
  devcon: string;
}

interface DirectoryShard {
  chainId: string;
  games: readonly { game_id: number; name: string }[];
}

export type CarryPart = keyof typeof PARTS;

interface CarryRequest {
  path: (typeof CARRY_PATHS)[keyof typeof CARRY_PATHS];
  body: Record<string, string | number>;
}

interface CarryPlan {
  part: CarryPart;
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
  hasSeal: boolean;
  hasBunker: boolean;
}

interface ArchivedRealm {
  owner: bigint;
  glory: bigint;
}

interface SeasonArchive {
  changedFiles: readonly string[];
  accounts: readonly ArchivedAccount[];
  realms: readonly ArchivedRealm[];
}

interface ReadRequest {
  at: string;
  realmsId: bigint;
  creditId: string | null;
  amount: bigint;
}

interface SkinHolder {
  at: string;
  skin: number;
  realmsId: bigint | null;
}

type AmountKind = Exclude<keyof typeof CARRY_PATHS, "skin">;

export const seasonOneCarryPlan = (part: CarryPart, kept: KeptSeasons, shard: DirectoryShard): CarryRequest[] => {
  if (!isPermanentChain(shard.chainId)) throw new Error(`${shard.chainId} is not a permanent chain`);
  return carriesOf(part, kept, shard).map(({ kind, body }) => ({ path: CARRY_PATHS[kind], body }));
};

const carriesOf = (part: CarryPart, kept: KeptSeasons, { chainId, games }: DirectoryShard) => {
  const holdings = holdingsOf(kept);
  if (part === "eternal")
    return holdings.flatMap(({ realmsId, glory, skins }) => eternalCarries({ chainId, realmsId, glory, skins }));
  const gameId = seasonGameOf(games);
  return holdings.flatMap(({ realmsId, fragments }) => fragmentsCarries({ chainId, gameId, realmsId, fragments }));
};

const holdingsOf = (kept: KeptSeasons) => {
  const devconSkins = devconSkinsById(kept);
  const seasonOne = kept.seasonOne.flatMap((account) => {
    const realmsId = realmsIdOf(account);
    if (realmsId === null) return [];
    const devcon = devconSkins.get(BigInt(realmsId))?.skins ?? [];
    devconSkins.delete(BigInt(realmsId));
    return [
      {
        realmsId,
        glory: account.glory_raw,
        fragments: account.fragments,
        skins: [...seasonOneSkinsOf(account), ...devcon],
      },
    ];
  });
  const devconOnly = [...devconSkins.values()].map((holder) => ({ ...holder, glory: "0", fragments: 0 }));
  return [...seasonOne, ...devconOnly];
};

const seasonOneSkinsOf = ({ seal_granted_at, starknet_bunker }: KeptAccount): number[] => [
  ...(seal_granted_at === null ? [] : [SEASON_ONE]),
  ...(starknet_bunker === null ? [] : [BUNKER]),
];

const devconSkinsById = ({ seasonOne, seasonZero, devcon }: KeptSeasons) => {
  const idByAddress = new Map([
    ...seasonOne.map((account) => [BigInt(account.season_one_address), realmsIdOf(account)] as const),
    ...seasonZero.map((account) => [BigInt(account.season_zero_address), account.realms_id] as const),
  ]);
  const holderOf = (address: string, skins: readonly number[]) => {
    const realmsId = idByAddress.get(BigInt(address));
    if (!realmsId) throw new Error("a Devcon holder has no Realms id in the archives");
    return [BigInt(realmsId), { realmsId, skins }] as const;
  };
  return new Map([
    ...devcon.regular.map((address) => holderOf(address, [DEVCON])),
    ...devcon.golden.map((address) => holderOf(address, [DEVCON, GOLDEN_DEVCON])),
  ]);
};

const realmsIdOf = ({ realms_id, starknet_bunker }: KeptAccount): string | null =>
  realms_id ?? starknet_bunker?.grant?.realms_id ?? null;

const seasonGameOf = (games: DirectoryShard["games"]): number => {
  const seasons = games.filter((game) => isSeasonGame(game.name));
  const [season] = seasons;
  if (!season || seasons.length !== 1) throw new Error(`the chain lists ${seasons.length} Season games, not one`);
  return season.game_id;
};

const countBySkin = (skins: readonly number[]) =>
  Object.fromEntries(CARRIED_SKINS.map((skin) => [skin, skins.filter((each) => each === skin).length]));

const totalsOf = (requests: readonly CarryRequest[]) => {
  const sent = (path: CarryRequest["path"]) => requests.filter((request) => request.path === path);
  const sum = (path: CarryRequest["path"], field: "glory" | "amount") =>
    sent(path).reduce((total, { body }) => total + BigInt(body[field] ?? 0), 0n);
  return {
    gloryCarries: sent(CARRY_PATHS.glory).length,
    gloryRaw: sum(CARRY_PATHS.glory, "glory").toString(),
    fragmentCredits: sent(CARRY_PATHS.fragments).length,
    fragments: sum(CARRY_PATHS.fragments, "amount").toString(),
    skins: countBySkin(sent(CARRY_PATHS.skin).map(({ body }) => Number(body.skin))),
  };
};

const readDirectoryShard = async (origin: string): Promise<DirectoryShard & { manifest: ShardManifest | null }> => {
  const response = await fetch(`${origin}/api/directory`);
  if (!response.ok) throw new Error(`${origin}/api/directory answered ${response.status}`);
  return ((await response.json()) as { shard: DirectoryShard & { manifest: ShardManifest | null } }).shard;
};

const readKeptAccounts = <T>(directory: string): T[] =>
  readFileSync(join(directory, "accounts.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as T);

const readKeptSeasons = (files: KeptFiles): KeptSeasons => ({
  seasonOne: readKeptAccounts<KeptAccount>(files.seasonOne),
  seasonZero: readKeptAccounts<SeasonZeroAccount>(files.seasonZero),
  devcon: JSON.parse(readFileSync(files.devcon, "utf8")) as DevconList,
});

const writePlan = async (files: KeptFiles, part: CarryPart, origin: string, planFile: string) => {
  const kept = readKeptSeasons(files);
  const requests = seasonOneCarryPlan(part, kept, await readDirectoryShard(origin));
  writeFileSync(planFile, `${JSON.stringify({ part, origin, requests } satisfies CarryPlan)}\n`, { mode: 0o600 });
  console.log(JSON.stringify({ part, origin, accounts: kept.seasonOne.length, ...totalsOf(requests) }));
};

const sendOne = async (origin: string, token: string, request: CarryRequest) => {
  const response = await fetch(`${origin}${request.path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(request.body),
  });
  if (response.ok) return { request, refusal: null };
  const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
  const code = typeof answer?.error === "string" ? answer.error : "no reason given";
  return { request, refusal: `${response.status} ${code}` };
};

const sendPass = async (origin: string, token: string, requests: readonly CarryRequest[]) => {
  const refused: { request: CarryRequest; refusal: string }[] = [];
  for (let start = 0; start < requests.length; start += SENT_AT_ONCE) {
    const batch = requests.slice(start, start + SENT_AT_ONCE);
    const answers = await Promise.all(batch.map((request) => sendOne(origin, token, request)));
    refused.push(...answers.flatMap(({ request, refusal }) => (refusal === null ? [] : [{ request, refusal }])));
  }
  return refused;
};

const countByRefusal = (refused: readonly { refusal: string }[]) => {
  const counts: Record<string, number> = {};
  for (const { refusal } of refused) counts[refusal] = (counts[refusal] ?? 0) + 1;
  return counts;
};

const deletedFileOf = (planFile: string) => `${planFile}.deleted`;

const readDeleted = (planFile: string): ReadonlySet<string> => {
  if (!existsSync(deletedFileOf(planFile))) return new Set();
  const { deleted } = JSON.parse(readFileSync(deletedFileOf(planFile), "utf8")) as { deleted: CarryRequest[] };
  return new Set(deleted.map((request) => JSON.stringify(request)));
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
    hasSeal: row.seal_granted_at !== null && countOf(row.seal_granted_at) > 0n,
    hasBunker: bunker !== null,
  };
};

const checkedReader = (directory: string) => {
  const checksums = readChecksums(directory);
  const changedFiles: string[] = [];
  const readChecked = (file: string) => {
    const text = readFileSync(join(directory, file), "utf8");
    if (createHash("sha256").update(text).digest("hex") !== checksums.get(file)) changedFiles.push(file);
    return text;
  };
  return { changedFiles, readChecked };
};

const readArchive = (directory: string): SeasonArchive => {
  const { changedFiles, readChecked } = checkedReader(directory);
  const accounts = readLines("accounts.jsonl", readChecked("accounts.jsonl"), readAccount);
  const realms = readLines("realms.jsonl", readChecked("realms.jsonl"), (row) => ({
    owner: idOf(row.owner),
    glory: amountOf(row.glory_raw),
  }));
  readChecked("board.json");
  return { changedFiles, accounts, realms };
};

const readSeasonZero = (directory: string) => {
  const { changedFiles, readChecked } = checkedReader(directory);
  const accounts = readLines("Season 0 accounts.jsonl", readChecked("accounts.jsonl"), (row) => ({
    realmsId: row.realms_id === null ? null : idOf(row.realms_id),
    address: idOf(row.season_zero_address),
  }));
  return { changedFiles: changedFiles.map((file) => `Season 0 ${file}`), accounts };
};

const readDevconList = (file: string) =>
  readWithoutQuoting("the Devcon list", () => {
    const list = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown[]>;
    const addressesOf = (group: keyof typeof DEVCON_HOLDERS) => list[group]!.map(idOf);
    return { golden: addressesOf("golden"), regular: addressesOf("regular") };
  });

const isPart = (part: unknown): part is CarryPart => typeof part === "string" && Object.hasOwn(PARTS, part);

const readPlan = (planFile: string): CarryPlan =>
  readWithoutQuoting("the plan", () => {
    const plan = JSON.parse(readFileSync(planFile, "utf8")) as CarryPlan;
    if (!Array.isArray(plan.requests)) throw new Error("no requests");
    if (!isPart(plan.part)) throw new Error("no part");
    return plan;
  });

const requestAt = (index: number) => `plan request ${index + 1}`;

const readRequests = (kind: AmountKind, requests: readonly CarryRequest[]): ReadRequest[] =>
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

const targetDifferences = ({ part, origin, requests }: CarryPlan): Difference[] => {
  const paths: readonly string[] = PARTS[part].map((kind) => CARRY_PATHS[kind]);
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

const requestDifference = (kind: AmountKind, account: ArchivedAccount, sent: readonly ReadRequest[]): string | null => {
  const [request, ...repeats] = sent;
  if (!request) return "missing";
  if (repeats.length > 0) return "listed twice";
  if (request.amount !== account[kind]) return "amount differs";
  return kind === "fragments" && request.creditId !== account.creditId ? "credit id differs" : null;
};

const checkKind = (kind: AmountKind, accounts: readonly ArchivedAccount[], requests: readonly ReadRequest[]) => {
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

const readSkinRequests = (requests: readonly CarryRequest[]) =>
  requests.flatMap(({ path, body }, index) => {
    if (path !== CARRY_PATHS.skin) return [];
    const at = requestAt(index);
    return [readWithoutQuoting(at, () => ({ at, skin: Number(countOf(body.skin)), realmsId: idOf(body.realmsId) }))];
  });

const devconDifferences = ({ golden, regular }: ReturnType<typeof readDevconList>): Difference[] => {
  const isKnownList =
    golden.length === DEVCON_HOLDERS.golden &&
    regular.length === DEVCON_HOLDERS.regular &&
    new Set([...golden, ...regular]).size === golden.length + regular.length;
  return isKnownList ? [] : [{ kind: "another Devcon list", at: `${golden.length} golden, ${regular.length} regular` }];
};

const skinHoldersIn = (
  seasonOne: readonly ArchivedAccount[],
  seasonZero: ReturnType<typeof readSeasonZero>["accounts"],
  devcon: ReturnType<typeof readDevconList>,
) => {
  const idsAt = (address: bigint) => [
    ...new Set(
      [...seasonZero, ...seasonOne]
        .filter((account) => account.address === address && account.realmsId !== null)
        .map(({ realmsId }) => realmsId!),
    ),
  ];
  const devconHolders = (group: keyof typeof DEVCON_HOLDERS, skins: readonly number[]) =>
    devcon[group].flatMap((address, index) => {
      const [realmsId, another] = idsAt(address);
      const holder = { at: `Devcon ${group}:${index + 1}`, realmsId: another ? null : (realmsId ?? null) };
      return skins.map((skin) => ({ ...holder, skin }));
    });
  const accountHolders = (skin: number, holds: (account: ArchivedAccount) => boolean) =>
    seasonOne.filter(holds).map(({ at, realmsId }) => ({ at, skin, realmsId }));
  return [
    ...accountHolders(SEASON_ONE, ({ hasSeal }) => hasSeal),
    ...accountHolders(BUNKER, ({ hasBunker }) => hasBunker),
    ...devconHolders("regular", [DEVCON]),
    ...devconHolders("golden", [DEVCON, GOLDEN_DEVCON]),
  ] satisfies SkinHolder[];
};

const checkSkins = (holders: readonly SkinHolder[], requests: ReturnType<typeof readSkinRequests>) => {
  const grantOf = ({ skin, realmsId }: { skin: number; realmsId: bigint | null }) => `${skin}:${realmsId}`;
  const due = holders.filter(({ realmsId }) => realmsId !== null);
  const skipped = holders.filter(({ realmsId }) => realmsId === null);
  const dueGrants = new Set(due.map(grantOf));
  const sentGrants = requests.map(grantOf);
  const skippedBunkers = skipped.filter(({ skin }) => skin === BUNKER);
  const isKnownSkip = skipped.length === skippedBunkers.length && skipped.length === BUNKER_HOLDERS_WITHOUT_ID;
  return {
    requests: requests.length,
    bySkin: countBySkin(requests.map(({ skin }) => skin)),
    skipped: skipped.length,
    differences: [
      ...due
        .filter((holder) => !sentGrants.includes(grantOf(holder)))
        .map(({ at, skin }) => ({ kind: `skin ${skin} missing`, at })),
      ...requests
        .filter((request) => !dueGrants.has(grantOf(request)))
        .map(({ at, skin }) => ({ kind: `skin ${skin} not due`, at })),
      ...requests
        .filter((request, index) => sentGrants.indexOf(grantOf(request)) !== index)
        .map(({ at, skin }) => ({ kind: `skin ${skin} listed twice`, at })),
      ...(isKnownSkip ? [] : [{ kind: "skin holders skipped", at: skipped.map(({ at }) => at).join(", ") || "none" }]),
    ],
  };
};

const gamesNamedBy = (requests: readonly CarryRequest[]) => [
  ...new Set(requests.filter(({ path }) => path === CARRY_PATHS.fragments).map(({ body }) => Number(body.gameId))),
];

const checkEternal = (files: KeptFiles, archive: SeasonArchive, requests: readonly CarryRequest[]) => {
  const seasonZero = readSeasonZero(files.seasonZero);
  const devcon = readDevconList(files.devcon);
  const { differences: gloryDifferences, ...glory } = checkKind(
    "glory",
    archive.accounts,
    readRequests("glory", requests),
  );
  const { differences: skinDifferences, ...skins } = checkSkins(
    skinHoldersIn(archive.accounts, seasonZero.accounts, devcon),
    readSkinRequests(requests),
  );
  const archived = sum(archive.accounts.filter(({ realmsId }) => realmsId !== null).map((account) => account.glory));
  const totals = `the archive holds ${archived}, the plan carries ${glory.total}, expected ${CARRIED_GLORY}`;
  return {
    summary: { glory, skins },
    differences: [
      ...seasonZero.changedFiles.map((at) => ({ kind: "archive file changed", at })),
      ...devconDifferences(devcon),
      ...gloryDifferences,
      ...skinDifferences,
      ...(glory.total === CARRIED_GLORY ? [] : [{ kind: "wrong glory total", at: totals }]),
    ],
  };
};

const checkFragments = (archive: SeasonArchive, requests: readonly CarryRequest[]) => {
  const { differences, ...fragments } = checkKind("fragments", archive.accounts, readRequests("fragments", requests));
  const games = gamesNamedBy(requests);
  return {
    summary: { fragments, games },
    differences: [
      ...differences,
      ...(games.length === 1 ? [] : [{ kind: `${games.length} games named, not one`, at: "plan" }]),
    ],
  };
};

export const checkPlan = (files: KeptFiles, plan: CarryPlan) => {
  const archive = readArchive(files.seasonOne);
  const { summary, differences: own } =
    plan.part === "eternal" ? checkEternal(files, archive, plan.requests) : checkFragments(archive, plan.requests);
  const differences = [...archiveDifferences(archive), ...targetDifferences(plan), ...own];
  return { summary: { part: plan.part, ...summary, differences: differences.length }, differences };
};

const reportCheck = (files: KeptFiles, plan: CarryPlan): boolean => {
  const { summary, differences } = checkPlan(files, plan);
  console.log(JSON.stringify(summary, (_, value) => (typeof value === "bigint" ? value.toString() : value)));
  for (const { kind, at } of differences) console.log(`${kind}: ${at}`);
  return differences.length === 0;
};

export const checkGlory = (files: KeptFiles): boolean => {
  const chain = { chainId: `0x${CARRY_CHAIN.toString(16)}`, games: [] };
  const requests = seasonOneCarryPlan("eternal", readKeptSeasons(files), chain);
  return reportCheck(files, { part: "eternal", origin: CARRY_ORIGIN, requests });
};

export const sendPlan = async (files: KeptFiles, planFile: string, token: string): Promise<boolean> => {
  const plan = readPlan(planFile);
  if (!reportCheck(files, plan)) return false;
  const { origin, requests } = plan;
  const deleted: CarryRequest[] = [];
  let left: readonly CarryRequest[] = requests;
  let refusals: Record<string, number> = {};
  for (let pass = 0; pass < PASSES && left.length > 0; pass += 1) {
    const refused = await sendPass(origin, token, left);
    const failed = refused.filter(({ refusal }) => refusal !== ACCOUNT_DELETED);
    deleted.push(...refused.filter(({ refusal }) => refusal === ACCOUNT_DELETED).map(({ request }) => request));
    left = failed.map(({ request }) => request);
    refusals = countByRefusal(failed);
  }
  writeFileSync(`${planFile}.failed`, `${JSON.stringify({ failed: left })}\n`, { mode: 0o600 });
  writeFileSync(deletedFileOf(planFile), `${JSON.stringify({ deleted })}\n`, { mode: 0o600 });
  console.log(
    JSON.stringify({
      sent: requests.length - left.length - deleted.length,
      deletedAccounts: { requests: deleted.length, ...totalsOf(deleted) },
      failed: left.length,
      refusals,
    }),
  );
  return left.length === 0;
};

export const readBack = async (files: KeptFiles, planFile: string): Promise<boolean> => {
  const plan = readPlan(planFile);
  if (!reportCheck(files, plan)) return false;
  const { chainId, manifest } = await readDirectoryShard(plan.origin);
  if (!manifest) throw new Error("the directory does not reach the chain");
  if (BigInt(chainId) !== CARRY_CHAIN) throw new Error(`the directory lists ${chainId}`);
  const rows = await rowsOnChain(manifest);
  const deleted = readDeleted(planFile);
  const absent = plan.requests.flatMap((request, index) =>
    isOnChain(rows, request.path, request.body) ? [] : [{ request, at: requestAt(index) }],
  );
  const missing = absent.filter(({ request }) => !deleted.has(JSON.stringify(request)));
  for (const { at } of missing) console.error(`not on the chain: ${at}`);
  console.log(
    JSON.stringify({
      onChain: plan.requests.length - absent.length,
      deletedAccounts: absent.length - missing.length,
      missing: missing.length,
    }),
  );
  return missing.length === 0;
};

const isOnChain = (rows: CarriedRows, path: CarryRequest["path"], body: CarryRequest["body"]): boolean => {
  const realmsId = String(body.realmsId);
  if (path === CARRY_PATHS.glory) return rows.wonGlory(realmsId, BigInt(body.glory!));
  if (path === CARRY_PATHS.skin) return rows.holdsSkin(realmsId, Number(body.skin));
  return rows.wasCredited(realmsId, Number(body.gameId), String(body.id), BigInt(body.amount!));
};

const main = async ([command, seasonOne, seasonZero, devcon, ...rest]: string[]): Promise<boolean> => {
  if (!seasonOne || !seasonZero || !devcon) throw new Error(USAGE);
  const files: KeptFiles = { seasonOne, seasonZero, devcon };
  if (command === "plan") {
    const [part, origin, planFile, ...extra] = rest;
    if (!isPart(part) || !origin || !planFile || extra.length > 0) throw new Error(USAGE);
    await writePlan(files, part, origin, planFile);
    return true;
  }
  if (command === "check-glory" && rest.length === 0) return checkGlory(files);
  const [planFile, ...extra] = rest;
  const token = process.env.OPERATOR_TOKEN;
  if (!planFile || extra.length > 0) throw new Error(USAGE);
  if (command === "check") return reportCheck(files, readPlan(planFile));
  if (command === "send" && token) return sendPlan(files, planFile, token);
  if (command === "read-back") return readBack(files, planFile);
  throw new Error(USAGE);
};

if (import.meta.main && !(await main(process.argv.slice(2)))) process.exit(1);
