import environments from "../../../deploy/first/environments.json";
import { directoryShard } from "./directory";
import type { IdentityEnv } from "./env";
import { json } from "./http";
import { readPaidPurchases, type PaidPurchase } from "./paid-purchases";
import type { PublicRevenue, RevenueItem } from "@realms-world/identity";

const ACCOUNT_COUNT_SECONDS = 3_600;
const REVENUE_SECONDS = 60;

export const readableByDocs = (response: Response, environment: IdentityEnv["ENVIRONMENT"]): Response => {
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", docsOriginOf(environment));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

const docsOriginOf = (environment: IdentityEnv["ENVIRONMENT"]): string => {
  const deployment = Object.values(environments).find(({ worker }) => worker === environment);
  if (!deployment) throw new Error(`No deployment serves the ${environment} identity Worker`);
  return deployment.docs.origin;
};

export const handleAccountCount = async (request: Request, db: D1Database, cache: Cache): Promise<Response> => {
  const key = new Request(new URL("/api/stats/accounts", request.url));
  const cached = await cache.match(key);
  if (cached) return cached;
  const counted = await db
    .prepare(
      `SELECT COUNT(*) AS "accounts" FROM "user" u
       WHERE NOT EXISTS (SELECT 1 FROM "account_deletions" d WHERE d."realms_id" = u."realmsId")`,
    )
    .first<{ accounts: number }>();
  if (!counted) throw new Error("account_count_unanswered");
  const response = Response.json(
    { accounts: counted.accounts },
    { headers: { "cache-control": `public, max-age=${ACCOUNT_COUNT_SECONDS}` } },
  );
  await cache.put(key, response.clone());
  return response;
};

interface Tally {
  count: number;
  cents: number;
}

const itemOf = ({ target }: PaidPurchase): RevenueItem =>
  target.kind !== "fragments" && target.gift ? "gift" : target.kind;
const utcDayOf = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

const tallyBy = <K extends string>(sales: PaidPurchase[], keyOf: (sale: PaidPurchase) => K) => {
  const groups = new Map<K, Tally>();
  for (const sale of sales) {
    const group = groups.get(keyOf(sale)) ?? { count: 0, cents: 0 };
    group.count += 1;
    group.cents += sale.cents;
    groups.set(keyOf(sale), group);
  }
  return [...groups].map(([key, tally]) => ({ key, ...tally })).sort((a, b) => a.key.localeCompare(b.key));
};

const revenueOf = (game: number, purchases: PaidPurchase[]): PublicRevenue => {
  const sales = purchases.filter((purchase) => !purchase.refunded);
  return {
    game,
    paid: {
      count: sales.length,
      cents: sales.reduce((sum, sale) => sum + sale.cents, 0),
      payers: new Set(sales.flatMap((sale) => (sale.owner === null ? [] : [sale.owner]))).size,
    },
    days: tallyBy(sales, (sale) => utcDayOf(sale.paidAt)).map(({ key, ...tally }) => ({ day: key, ...tally })),
    rails: tallyBy(sales, (sale) => sale.rail).map(({ key, ...tally }) => ({ rail: key, ...tally })),
    items: tallyBy(sales, itemOf).map(({ key, ...tally }) => ({ item: key, ...tally })),
  };
};

const gameParam = (request: Request): number | null => {
  const game = new URL(request.url).searchParams.get("game");
  return game !== null && /^[1-9][0-9]{0,8}$/.test(game) ? Number(game) : null;
};

export const handleRevenue = async (request: Request, db: D1Database, cache: Cache): Promise<Response> => {
  const game = gameParam(request);
  if (game === null) return json({ error: "game_required" }, 400);
  const key = new Request(new URL(`/api/stats/revenue?game=${game}`, request.url));
  const cached = await cache.match(key);
  if (cached) return cached;
  const shard = await directoryShard(db);
  if (!shard) return json({ error: "shard_unavailable" }, 503);
  const purchases = await readPaidPurchases(db, { chainId: shard.chainId, gameId: game });
  const response = Response.json(revenueOf(game, purchases), {
    headers: { "cache-control": `public, max-age=${REVENUE_SECONDS}` },
  });
  await cache.put(key, response.clone());
  return response;
};
