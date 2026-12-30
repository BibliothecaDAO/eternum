import { readFileSync } from "node:fs";
import { StructureType } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { seasonOneRealmOf, type SeasonOneArchive } from "../../../packages/core/src/sync/season-archives/season-one";
import {
  boardPlayers,
  boardRealms,
  type KeptRealm,
  seasonZeroPlayers,
  type StoredEvent,
  type StoredRow,
} from "./season-one-board";

const BOARD = readFileSync(
  new URL("../../../packages/core/src/sync/season-archives/season-one.json", import.meta.url),
  "utf8",
);
const GAMES_SEED = /"seed": "\d+"/;

const realm = (home: string, glory: string, more: Partial<KeptRealm> = {}): KeptRealm => ({
  home,
  owner: `${home}aa`,
  realms_id: `0x0${home.slice(2)}`,
  realm_id: Number(home),
  aspect: 3,
  glory_raw: glory,
  contribution_raw: "7000000000",
  place: null,
  level: 2,
  deepest_depth: 1,
  payout: null,
  ...more,
});

async function* each<Item>(items: Item[]) {
  yield* items;
}

const battle = (attacker: string, defender: string): StoredEvent => ({
  model: "BattleEvent",
  value: { attacker_owner: attacker, defender_owner: defender },
});
const told = (owner: string, story: Record<string, unknown>): StoredEvent => ({
  model: "StoryEvent",
  value: { owner, story },
});

it("orders the Realms by Glory then age, and adds up what each one did", async () => {
  const rows: StoredRow[] = [
    { model: "QuestProgress", row: { value: { home: "0x2", completed_level: "0x1" } } },
    { model: "QuestProgress", row: { value: { home: "0x2", completed_level: "0x0" } } },
    { model: "Seal", row: { value: {} } },
  ];
  const events = [
    battle("0x2", "0x0"),
    battle("0x2", "0x1"),
    battle("0x1", "0x1"),
    told("0x2aa", { ExplorationReward: {} }),
    told("0x2aa", { SitePayout: { category: StructureType.Rift } }),
    told("0x99", { ExplorationReward: {} }),
  ];
  const kept = {
    realms: [
      realm("0x1", "0"),
      realm("0x2", "5000000000", { payout: { lords_wei: "2900000000000000000" } }),
      realm("0x3", "5000000000"),
    ],
    sealed: new Set([0x2aan]),
    rows: each(rows),
    events: each(events),
  };
  const saved = await boardRealms(kept);
  expect(saved.map(({ realmId, glory, contribution, battles }) => [realmId, glory, contribution, battles])).toEqual([
    [2, 5_000_000_000n, 7_000_000_000n, 2],
    [3, 5_000_000_000n, 7_000_000_000n, 0],
    [1, 0n, 7_000_000_000n, 2],
  ]);
  expect(saved[0]).toMatchObject({
    quests: 1,
    tiles: 1,
    seal: true,
    lords: 2.9,
    sites: { Camp: 0, Rift: 1, Ruin: 0, Beasts: 0, VeilBoss: 0, DeepShadow: 0 },
  });
});

it("names a row's account by its place in the file, and leaves out a Realm with none", () => {
  expect(boardPlayers([realm("0x1", "0"), realm("0x2", "9"), realm("0x3", "1", { realms_id: null })])).toEqual([
    [1, "0x2"],
    [3, "0x1"],
  ]);
});

it("matches Season 0's accounts to their rows by address however it is written, and leaves out one with no Realms id", () => {
  const board = [{ address: "0x0a1" }, { address: "0xb2" }, { address: "0xc3" }];
  const accounts = [
    { realms_id: "0x0c", season_zero_address: "0xc3" },
    { realms_id: "0x0a", season_zero_address: "0xa1" },
    { realms_id: null, season_zero_address: "0xb2" },
    { realms_id: "0x0d", season_zero_address: "0xd4" },
  ];
  expect(seasonZeroPlayers(accounts, board)).toEqual([
    [3, "0xc"],
    [1, "0xa"],
  ]);
});

it("holds the board's Glory over its 1,204 Realms, 122 of them with some, and 106 paid", () => {
  const { realms, totals } = JSON.parse(BOARD) as SeasonOneArchive;
  const saved = realms.map(seasonOneRealmOf);
  expect(saved).toHaveLength(1204);
  expect(saved.reduce((sum, { glory }) => sum + glory, 0n)).toBe(40_952_000_000_000n);
  expect(saved.filter(({ glory }) => glory > 0n)).toHaveLength(122);
  expect(saved.filter(({ glory }) => glory >= 1_000_000_000n)).toHaveLength(118);
  expect(saved.filter(({ lords }) => lords > 0)).toHaveLength(106);
  expect(saved.reduce((sum, { tiles }) => sum + tiles, 0)).toBe(totals.tiles_explored);
});

it("holds no address, entity id, account, name or link: only the chain's name is a hex number", () => {
  const { chain_id, realms } = JSON.parse(BOARD) as SeasonOneArchive;
  expect(BOARD.match(/0x[0-9a-f]+/gi)).toEqual([chain_id]);
  expect(BOARD).not.toMatch(/@|https?:|owner|address|realms_id|entity|home|wallet/i);
  const amounts = new Set(realms.flatMap(([, , glory, contribution]) => [glory, contribution]));
  const longNumbers =
    BOARD.replace(GAMES_SEED, "")
      .replace(chain_id, "")
      .match(/\d{12,}/g) ?? [];
  expect(longNumbers.filter((figure) => !amounts.has(figure))).toEqual([]);
  expect(
    realms.every((row) =>
      row.every((cell, index) => typeof cell === (index === 2 || index === 3 ? "string" : "number")),
    ),
  ).toBe(true);
});
