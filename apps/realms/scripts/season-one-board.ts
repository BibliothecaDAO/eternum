import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";

import { siteKindOf, type SiteKind } from "@bibliothecadao/eternum/expeditions";
import { compareAspectMembers } from "@bibliothecadao/eternum/game-client";
import { type HeraldGameDirectoryEntry, type HeraldRead, readHerald } from "@bibliothecadao/eternum/game-sync";
import type { AspectId } from "@bibliothecadao/types";
import { normalizeStarknetAddress } from "@realms-world/identity";

import seasonZero from "../../../packages/core/src/sync/season-archives/season-zero.json";
import {
  seasonOneRealmOf,
  seasonOneRowOf,
  type SeasonOneArchive,
  type SeasonOneRealm,
} from "../../../packages/core/src/sync/season-archives/season-one";
import type { SeasonZeroAccount } from "./season-one-carry";

const BOARD_FILE = new URL("../../../packages/core/src/sync/season-archives/season-one.json", import.meta.url).pathname;
const PLAYERS_PATHS = {
  players: "/api/operator/season-one-players",
  "season-zero-players": "/api/operator/season-zero-players",
} as const;
const WEI = 10n ** 18n;
const PARTS_OF_A_LORDS = 10_000n;
const COMPARED_REALMS = 40;
const HISTORY_PAGE = 100;
const USAGE = [
  "bun scripts/season-one-board.ts write <Season 1 archive> <origin>",
  "bun scripts/season-one-board.ts compare <Season 1 archive> <Herald>",
  "OPERATOR_TOKEN=<token> bun scripts/season-one-board.ts players <Season 1 archive> <origin>",
  "OPERATOR_TOKEN=<token> bun scripts/season-one-board.ts season-zero-players <Season 0 archive> <origin>",
].join("\n");

export interface KeptRealm {
  home: string;
  owner: string;
  realms_id: string | null;
  realm_id: number;
  aspect: AspectId;
  glory_raw: string;
  contribution_raw: string;
  place: number | null;
  level: number;
  deepest_depth: number;
  payout: { lords_wei: string } | null;
}

type Deeds = Pick<SeasonOneRealm, "quests" | "battles" | "tiles" | "sites">;
export type StoredRow = { model: string; row: { value: Record<string, unknown> } };
export type StoredEvent = { model: string; value: Record<string, unknown> };

interface KeptSeason {
  realms: readonly KeptRealm[];
  sealed: ReadonlySet<bigint>;
  rows: AsyncIterable<StoredRow>;
  events: AsyncIterable<StoredEvent>;
}

const noDeeds = (): Deeds => ({
  quests: 0,
  battles: 0,
  tiles: 0,
  sites: { Camp: 0, Rift: 0, Ruin: 0, Beasts: 0, VeilBoss: 0, DeepShadow: 0 },
});

const felt = (value: unknown): bigint => BigInt(String(value));

const inBoardOrder = (realms: readonly KeptRealm[]): KeptRealm[] =>
  [...realms].sort((a, b) =>
    compareAspectMembers(
      { glory: BigInt(a.glory_raw), home: BigInt(a.home) },
      { glory: BigInt(b.glory_raw), home: BigInt(b.home) },
    ),
  );

export const boardRealms = async ({ realms, sealed, rows, events }: KeptSeason): Promise<SeasonOneRealm[]> => {
  const byOwner = new Map(realms.map(({ owner }) => [BigInt(owner), noDeeds()]));
  const byHome = new Map(realms.map(({ home, owner }) => [BigInt(home), byOwner.get(BigInt(owner))!]));
  for await (const { model, row } of rows)
    if (model === "QuestProgress" && felt(row.value.completed_level) > 0n)
      byHome.get(felt(row.value.home))!.quests += 1;
  for await (const event of events) countDeed(byOwner, byHome, event);
  return inBoardOrder(realms).map((realm) => ({
    realmId: realm.realm_id,
    aspect: realm.aspect,
    glory: BigInt(realm.glory_raw),
    contribution: BigInt(realm.contribution_raw),
    level: realm.level,
    deepest: realm.deepest_depth,
    seal: sealed.has(BigInt(realm.owner)),
    lords: Number(BigInt(realm.payout?.lords_wei ?? 0) / (WEI / PARTS_OF_A_LORDS)) / Number(PARTS_OF_A_LORDS),
    ...byOwner.get(BigInt(realm.owner))!,
  }));
};

const countDeed = (
  byOwner: ReadonlyMap<bigint, Deeds>,
  byHome: ReadonlyMap<bigint, Deeds>,
  { model, value }: StoredEvent,
) => {
  if (model === "BattleEvent") {
    const sides = new Set([felt(value.attacker_owner), felt(value.defender_owner)]);
    for (const side of sides) {
      const deeds = byHome.get(side);
      if (deeds) deeds.battles += 1;
    }
    return;
  }
  const story = value.story as Record<string, { category?: unknown }> | undefined;
  const deeds = story && byOwner.get(felt(value.owner));
  if (!deeds) return;
  if ("ExplorationReward" in story) deeds.tiles += 1;
  if (story.SitePayout) deeds.sites[siteKindOf(Number(story.SitePayout.category))] += 1;
};

async function* readRows<Row>(file: string): AsyncGenerator<Row> {
  for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip()) }))
    if (line) yield JSON.parse(line) as Row;
}

const readKeptRows = <Row>(file: string): Row[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Row);

const readKeptSeason = (archive: string): KeptSeason => ({
  realms: readKeptRows<KeptRealm>(join(archive, "realms.jsonl")),
  sealed: new Set(
    readKeptRows<{ season_one_address: string; seal_granted_at: number | null }>(join(archive, "accounts.jsonl"))
      .filter(({ seal_granted_at }) => seal_granted_at !== null)
      .map(({ season_one_address }) => BigInt(season_one_address)),
  ),
  rows: readRows<StoredRow>(join(archive, "raw/review.jsonl.gz")),
  events: readRows<StoredEvent>(join(archive, "raw/history.jsonl.gz")),
});

const readJson = async <T>(address: string): Promise<T> => {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${new URL(address).pathname} answered ${response.status}`);
  return response.json() as Promise<T>;
};

const readEntry = async (origin: string, chainId: string) => {
  const { games } = await readJson<{ games: (HeraldGameDirectoryEntry & Record<string, unknown>)[] }>(
    `${origin}/api/directory/history?limit=100`,
  );
  const entry = games.find((game) => game.chainId === chainId && game.season_number === 1);
  if (!entry) throw new Error("the history does not hold Season 1");
  const { chainId: _chain, shardUrl, slotId: _slot, ...game } = entry;
  return { game: game as unknown as HeraldGameDirectoryEntry, herald: String(shardUrl) };
};

interface KeptBoard {
  glory_raw: string;
  winner: number;
  realms: number;
  aspects: readonly { aspect: AspectId; height: number; realms: number; glory_raw: string }[];
}

const sum = (amounts: readonly bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);

const boardProblems = (
  { game, totals, realms }: SeasonOneArchive,
  kept: KeptBoard,
  places: readonly (number | null)[],
): string[] => {
  const saved = realms.map(seasonOneRealmOf);
  const race = game.aspect_race;
  return [
    ["the realms", saved.length === kept.realms && game.player_count === kept.realms],
    ["the winner", race?.winner === kept.winner],
    ["Glory", sum(saved.map(({ glory }) => glory)) === BigInt(kept.glory_raw)],
    ["the places", places.every((place, index) => place === (saved[index]!.glory > 0n ? index + 1 : null))],
    ["tiles", sum(saved.map(({ tiles }) => BigInt(tiles))) === BigInt(totals.tiles_explored)],
    ["battles", sum(saved.map(({ battles }) => BigInt(battles))) >= BigInt(totals.battles)],
    ...kept.aspects.flatMap(({ aspect, height, realms: members, glory_raw }): [string, boolean][] => {
      const own = saved.filter((realm) => realm.aspect === aspect);
      return [
        [`Aspect ${aspect}'s height`, race?.heights[aspect] === height],
        [`Aspect ${aspect}'s members`, own.length === members && game.aspect_members?.[aspect] === members],
        [`Aspect ${aspect}'s Glory`, sum(own.map(({ glory }) => glory)) === BigInt(glory_raw)],
      ];
    }),
  ].flatMap(([what, holds]) => (holds ? [] : [`${what} differ from the archive`]));
};

const writeBoard = async (archive: string, origin: string): Promise<boolean> => {
  const kept = readKeptSeason(archive);
  const source = JSON.parse(readFileSync(join(archive, "source.json"), "utf8")) as {
    chain_id: string;
    read_at: string;
    herald: { confirmed_block: number };
  };
  const { game, herald } = await readEntry(origin, source.chain_id);
  const stats = await readHerald(herald, "stats", { id: game.game_id });
  const board: SeasonOneArchive = {
    version: 1,
    chain_id: source.chain_id,
    confirmed_block: source.herald.confirmed_block,
    read_at: source.read_at,
    game,
    totals: { tiles_explored: stats.tiles_explored, battles: stats.battles, transactions: stats.transactions.total },
    realms: (await boardRealms(kept)).map(seasonOneRowOf),
  };
  const problems = boardProblems(
    board,
    JSON.parse(readFileSync(join(archive, "board.json"), "utf8")) as KeptBoard,
    inBoardOrder(kept.realms).map(({ place }) => place),
  );
  problems.forEach((problem) => console.error(problem));
  if (problems.length > 0) return false;
  writeFileSync(BOARD_FILE, boardText(board));
  console.log(JSON.stringify({ realms: board.realms.length, bytes: boardText(board).length }));
  return true;
};

const boardText = ({ realms, ...header }: SeasonOneArchive): string =>
  `${JSON.stringify({ ...header, realms: [] }, null, 2).replace(/\[\]\n}$/, `[\n${realms.map((row) => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]\n}`)}\n`;

const readBoard = () => (JSON.parse(readFileSync(BOARD_FILE, "utf8")) as SeasonOneArchive).realms.map(seasonOneRealmOf);

const compareWithHerald = async (archive: string, herald: string): Promise<boolean> => {
  const saved = readBoard();
  const owners = inBoardOrder(readKeptRows<KeptRealm>(join(archive, "realms.jsonl"))).map(({ owner }) => owner);
  const step = Math.floor(owners.length / COMPARED_REALMS);
  const counts = { compared: 0, tooManyForOnePage: 0, different: 0 };
  for (let row = 0; row < owners.length; row += step)
    for (const { read, held, page } of await readLiveCard(herald, owners[row]!, saved[row]!)) {
      if (page.next_cursor !== null) counts.tooManyForOnePage += 1;
      else if (page.items.length === held) counts.compared += 1;
      else {
        counts.different += 1;
        console.error(`row ${row + 1}: ${JSON.stringify(read)}: ${held} saved, ${page.items.length} served`);
      }
    }
  console.log(JSON.stringify(counts));
  return counts.different === 0;
};

const readLiveCard = (herald: string, owner: string, realm: SeasonOneRealm) =>
  Promise.all(
    heraldReadsOf(realm).map(async ([read, held]) => ({
      read,
      held,
      page: await readHerald(herald, "history", { id: 1, owner, limit: HISTORY_PAGE, ...read }),
    })),
  );

const heraldReadsOf = ({
  battles,
  tiles,
  sites,
}: SeasonOneRealm): [Pick<HeraldRead<"history">, "model" | "story">, number][] => [
  [{ model: "BattleEvent" }, battles],
  [{ story: "ExplorationReward" }, tiles],
  [{ story: "SitePayout" }, Object.values<number>(sites satisfies Record<SiteKind, number>).reduce((a, b) => a + b, 0)],
];

type PlayerRow = [row: number, realmsId: string];

export const boardPlayers = (realms: readonly KeptRealm[]): PlayerRow[] =>
  inBoardOrder(realms).flatMap(({ realms_id }, index) =>
    realms_id === null ? [] : [[index + 1, normalizeStarknetAddress(realms_id)] as PlayerRow],
  );

export const seasonZeroPlayers = (
  accounts: readonly SeasonZeroAccount[],
  board: readonly { address: string }[] = seasonZero.leaderboard.entries,
): PlayerRow[] => {
  const rows = new Map(board.map(({ address }, index) => [BigInt(address), index + 1]));
  return accounts.flatMap(({ realms_id, season_zero_address }) => {
    const row = rows.get(BigInt(season_zero_address));
    return realms_id === null || row === undefined ? [] : [[row, normalizeStarknetAddress(realms_id)] as PlayerRow];
  });
};

const sendPlayers = async (
  path: (typeof PLAYERS_PATHS)[keyof typeof PLAYERS_PATHS],
  players: readonly PlayerRow[],
  origin: string,
  token: string,
): Promise<boolean> => {
  const response = await fetch(`${origin}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ players }),
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  const { held } = (await response.json()) as { held: number };
  console.log(JSON.stringify({ sent: players.length, held }));
  return held > 0;
};

const main = async ([command, archive, address, ...extra]: string[]): Promise<boolean> => {
  const token = process.env.OPERATOR_TOKEN;
  if (!archive || !address || extra.length > 0) throw new Error(USAGE);
  if (command === "write") return writeBoard(archive, address);
  if (command === "compare") return compareWithHerald(archive, address);
  if (command === "players" && token) {
    const realms = readKeptRows<KeptRealm>(join(archive, "realms.jsonl"));
    return sendPlayers(PLAYERS_PATHS[command], boardPlayers(realms), address, token);
  }
  if (command === "season-zero-players" && token) {
    const accounts = readKeptRows<SeasonZeroAccount>(join(archive, "accounts.jsonl"));
    return sendPlayers(PLAYERS_PATHS[command], seasonZeroPlayers(accounts), address, token);
  }
  throw new Error(USAGE);
};

if (import.meta.main && !(await main(process.argv.slice(2)))) process.exit(1);
