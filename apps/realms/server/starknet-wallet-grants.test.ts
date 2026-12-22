import { expect, it, vi } from "vitest";

import { grantStarknetWalletOf } from "./fragment-credit";
import { grantStarknetWallets, type StarknetWalletGrantWorld } from "./starknet-wallet-grants";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const GAME = { chainId: "0x1", gameId: 7 };
const LISTED_GAME = { ...GAME, shardUrl: "https://shard.test", season: true };

const setup = async () => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  const account = (realmsId: string, address: string | null, createdAt: number) =>
    db
      .prepare(
        `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId", "address")
         VALUES (?1, ?1, ?1 || '@realms.test', 1, ?3, 1, ?1, ?2)`,
      )
      .bind(realmsId, address, createdAt);
  const linked = (realmsId: string, wallet: string, replacedAt: number | null) =>
    db
      .prepare(`INSERT INTO wallet_link_history (account, wallet, linked_at, replaced_at) VALUES (?1, ?2, 1, ?3)`)
      .bind(realmsId, wallet, replacedAt);
  await db.batch([
    account("0xa1", "0xw1", 1),
    linked("0xa1", "0xw1", null),
    account("0xb2", null, 2),
    account("0xc3", "0xw2", 3),
    linked("0xd4", "0xw2", 5),
    linked("0xc3", "0xW2", null),
  ]);
  const grant = vi.fn(async (_grant: unknown) => Response.json({ id: "0x1", account: "0x123", amount: 100 }));
  const world: StarknetWalletGrantWorld = { db, openGames: async () => [GAME], grant, now: () => 1_800_000_000 };
  return { db, grant, world };
};

it("grants each account with a payout wallet once for good, never a wallet another account held, and keeps the receipt", async () => {
  const { db, grant, world } = await setup();
  await grantStarknetWallets(world);
  await grantStarknetWallets(world);
  expect(grant.mock.calls).toEqual([[{ ...GAME, realmsId: "0xa1" }]]);
  const receipts = await db
    .prepare(`SELECT "id", "realms_id" AS "realmsId", "kind", "amount", "status" FROM "operator_credits"`)
    .all();
  expect(receipts.results).toEqual([
    { id: "starknet-wallet:0xa1", realmsId: "0xa1", kind: "fragments", amount: 100, status: "done" },
  ]);
});

it("pays an account once for good: a new season's game and a new chain owe it nothing", async () => {
  const { grant, world } = await setup();
  await grantStarknetWallets(world);
  const nextGames = [
    { ...GAME, gameId: 8 },
    { chainId: "0x2", gameId: 1 },
  ];
  await grantStarknetWallets({ ...world, openGames: async () => nextGames });
  expect(grant.mock.calls).toEqual([[{ ...GAME, realmsId: "0xa1" }]]);
});

it("keeps an account the relay refused for the next run", async () => {
  const { grant, world } = await setup();
  grant.mockResolvedValueOnce(Response.json({ error: "value_service_unavailable" }, { status: 503 }));
  await grantStarknetWallets(world);
  await grantStarknetWallets(world);
  await grantStarknetWallets(world);
  expect(grant.mock.calls).toEqual([[{ ...GAME, realmsId: "0xa1" }], [{ ...GAME, realmsId: "0xa1" }]]);
});

const NEXT_SEASON = [{ ...GAME, gameId: 8 }];
const refusal = (error: string, status: number) => Response.json({ error }, { status });

it("asks the same game again when the relay's answer was lost, though a new season has opened since", async () => {
  const { db, grant, world } = await setup();
  grant.mockResolvedValueOnce(refusal("value_service_unavailable", 503));
  await grantStarknetWallets({ ...world, openGames: async () => [GAME, ...NEXT_SEASON] });
  const nextSeason = { ...world, openGames: async () => NEXT_SEASON };
  await grantStarknetWallets(nextSeason);
  await grantStarknetWallets(nextSeason);
  expect(grant.mock.calls).toEqual([[{ ...GAME, realmsId: "0xa1" }], [{ ...GAME, realmsId: "0xa1" }]]);
  const receipts = await db.prepare(`SELECT "game_id" AS "gameId", "amount", "status" FROM "operator_credits"`).all();
  expect(receipts.results).toEqual([{ gameId: 7, amount: 100, status: "done" }]);
});

it("pays in the new season once the game it tried has ended without paying", async () => {
  const { db, grant, world } = await setup();
  grant
    .mockResolvedValueOnce(refusal("value_service_unavailable", 503))
    .mockResolvedValueOnce(refusal("game_ended", 409));
  await grantStarknetWallets(world);
  const nextSeason = { ...world, openGames: async () => NEXT_SEASON };
  await grantStarknetWallets(nextSeason);
  await grantStarknetWallets(nextSeason);
  await grantStarknetWallets(nextSeason);
  expect(grant.mock.calls.map(([sent]) => (sent as { gameId: number }).gameId)).toEqual([7, 7, 8]);
  const receipts = await db.prepare(`SELECT "game_id" AS "gameId", "amount", "status" FROM "operator_credits"`).all();
  expect(receipts.results).toEqual([{ gameId: 8, amount: 100, status: "done" }]);
});

it("sends the relay only the grant's own fields when the open game carries more", async () => {
  const { world } = await setup();
  const grantStarknetWallet = vi.fn(async (_grant: unknown) => ({
    entry: { id: "0x1", account: "0x123", amount: 100 },
  }));
  const relay = { VALUE_RELAY: { grantStarknetWallet } } as unknown as Parameters<typeof grantStarknetWalletOf>[0];
  await grantStarknetWallets({ ...world, openGames: async () => [LISTED_GAME], grant: grantStarknetWalletOf(relay) });
  expect(grantStarknetWallet.mock.calls).toEqual([[{ ...GAME, realmsId: "0xa1" }]]);
});
