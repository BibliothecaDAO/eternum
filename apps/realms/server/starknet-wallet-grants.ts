import { STARKNET_WALLET_GRANT, starknetWalletGrantId } from "@realms-world/identity";

import type { IdentityEnv } from "./env";
import { grantStarknetWalletOf, type StarknetWalletGrant } from "./fragment-credit";
import { recordOperatorCredit } from "./operator-credits";
import { openFrontierGames, type NamedGame } from "./shop-game";

const ACCOUNTS_PER_GAME = 50;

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
  for (const game of await world.openGames())
    for (const realmsId of await accountsAwaitingGrant(world.db, game)) await grantAccount(world, game, realmsId);
}

async function grantAccount(world: StarknetWalletGrantWorld, game: NamedGame, realmsId: string) {
  const response = await world.grant({ ...game, realmsId });
  if (!response.ok) return warnRefusedGrant(realmsId, response);
  const { amount } = (await response.json()) as { amount: number };
  await recordOperatorCredit(world.db, grantRecordOf(game, realmsId, amount), world.now(), "done");
}

const warnRefusedGrant = async (realmsId: string, response: Response) =>
  console.warn("[starknet-wallet] the relay refused a grant", realmsId, response.status, await response.text());

const grantRecordOf = (game: NamedGame, realmsId: string, amount: number) => ({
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

const accountsAwaitingGrant = async (db: D1Database, game: NamedGame): Promise<string[]> =>
  (
    await db
      .prepare(
        `SELECT u."realmsId" AS "realmsId" FROM "user" u
         WHERE u."address" IS NOT NULL AND u."realmsId" IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM wallet_link_history h
             WHERE lower(h.wallet) = lower(u."address") AND lower(h.account) <> lower(u."realmsId"))
           AND NOT EXISTS (SELECT 1 FROM "operator_credits" c
             WHERE c."id" = 'starknet-wallet:' || lower(u."realmsId") AND c."kind" = 'fragments'
               AND c."chain_id" = lower(?1) AND c."game_id" = ?2 AND c."status" = 'done')
         ORDER BY u."createdAt" LIMIT ?3`,
      )
      .bind(game.chainId, game.gameId, ACCOUNTS_PER_GAME)
      .all<{ realmsId: string }>()
  ).results.map((row) => row.realmsId);
