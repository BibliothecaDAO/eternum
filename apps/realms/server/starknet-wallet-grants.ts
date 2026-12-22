import { STARKNET_WALLET_GRANT, starknetWalletGrantId } from "@realms-world/identity";

import type { IdentityEnv } from "./env";
import { grantStarknetWalletOf, type StarknetWalletGrant } from "./fragment-credit";
import { recordOperatorCredit } from "./operator-credits";
import { openFrontierGames, type NamedGame } from "./shop-game";

const ACCOUNTS_PER_RUN = 50;

export interface StarknetWalletGrantWorld {
  db: D1Database;
  openGames: () => Promise<NamedGame[]>;
  grant: (grant: StarknetWalletGrant) => Promise<Response>;
  now: () => number;
}

export const starknetWalletGrantWorldOf = (
  env: Pick<IdentityEnv, "DB" | "VALUE_RELAY">,
  fetchShard: typeof fetch,
): StarknetWalletGrantWorld => ({
  db: env.DB,
  openGames: () => openFrontierGames(env, fetchShard, Math.floor(Date.now() / 1000)),
  grant: grantStarknetWalletOf(env),
  now: () => Math.floor(Date.now() / 1000),
});

export async function grantStarknetWallets(world: StarknetWalletGrantWorld): Promise<void> {
  const [openGame] = await world.openGames();
  if (!openGame) return;
  for (const realmsId of await accountsAwaitingGrant(world.db)) await grantAccount(world, openGame, realmsId);
}

async function grantAccount(world: StarknetWalletGrantWorld, openGame: NamedGame, realmsId: string) {
  const game = (await gameAlreadyTried(world.db, realmsId)) ?? openGame;
  await recordOperatorCredit(world.db, grantRecordOf(game, realmsId, null), world.now(), "pending");
  const response = await world.grant({ ...game, realmsId });
  if (!response.ok) return keepOrForgetTry(world.db, realmsId, response);
  const { amount } = (await response.json()) as { amount: number };
  await recordOperatorCredit(world.db, grantRecordOf(game, realmsId, amount), world.now(), "done");
}

const gameAlreadyTried = (db: D1Database, realmsId: string): Promise<NamedGame | null> =>
  db
    .prepare(
      `SELECT "chain_id" AS "chainId", "game_id" AS "gameId" FROM "operator_credits"
       WHERE "id" = ?1 AND "kind" = 'fragments' AND "status" = 'pending' ORDER BY "created_at" LIMIT 1`,
    )
    .bind(starknetWalletGrantId(realmsId))
    .first<NamedGame>();

async function keepOrForgetTry(db: D1Database, realmsId: string, response: Response) {
  const { error } = (await response.json()) as { error: string };
  console.warn("[starknet-wallet] the relay refused a grant", realmsId, response.status, error);
  if (provesNothingWasPaid(error)) await forgetTry(db, realmsId);
}

const provesNothingWasPaid = (error: string) => error === "game_ended";

const forgetTry = (db: D1Database, realmsId: string) =>
  db
    .prepare(`DELETE FROM "operator_credits" WHERE "id" = ?1 AND "kind" = 'fragments' AND "status" = 'pending'`)
    .bind(starknetWalletGrantId(realmsId))
    .run();

const grantRecordOf = (game: NamedGame, realmsId: string, amount: number | null) => ({
  id: starknetWalletGrantId(realmsId),
  realmsId,
  chainId: game.chainId,
  gameId: game.gameId,
  kind: "fragments" as const,
  amount,
  packId: null,
  codeKind: null,
  label: STARKNET_WALLET_GRANT.label,
});

const accountsAwaitingGrant = async (db: D1Database): Promise<string[]> =>
  (
    await db
      .prepare(
        `SELECT u."realmsId" AS "realmsId" FROM "user" u
         WHERE u."address" IS NOT NULL AND u."realmsId" IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM wallet_link_history h
             WHERE lower(h.wallet) = lower(u."address") AND lower(h.account) <> lower(u."realmsId"))
           AND NOT EXISTS (SELECT 1 FROM "operator_credits" c
             WHERE c."id" = 'starknet-wallet:' || lower(u."realmsId") AND c."kind" = 'fragments'
               AND c."status" = 'done')
         ORDER BY u."createdAt" LIMIT ?1`,
      )
      .bind(ACCOUNTS_PER_RUN)
      .all<{ realmsId: string }>()
  ).results.map((row) => row.realmsId);
