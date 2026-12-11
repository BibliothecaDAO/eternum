import { layerswapRailOf, type IdentityEnv } from "./env";
import { checkLayerswapRoutes, type LayerswapRail, type RouteCheck } from "./layerswap";

const ROUTE_CHECK_EVERY_SECONDS = 600;
const ROUTE_CHECK_STALE_SECONDS = 1_800;

export interface RouteCheckWorld {
  db: D1Database;
  rail: (Pick<LayerswapRail, "apiKey"> & { fetch?: typeof fetch }) | null;
  now: () => number;
}

export const routeCheckWorldOf = (
  env: Pick<IdentityEnv, "DB" | "ENVIRONMENT" | "EVM_RPC_URL" | "LAYERSWAP_API_KEY" | "LAYERSWAP_WEBHOOK_SECRET">,
): RouteCheckWorld => ({ db: env.DB, rail: layerswapRailOf(env), now: () => Math.floor(Date.now() / 1000) });

interface StoredRouteCheck {
  checked_at: number;
  routes: string | null;
  failure: string | null;
}

export async function checkLayerswapRoutesWhenDue(world: RouteCheckWorld): Promise<void> {
  if (!world.rail) return;
  const last = await readRouteCheck(world.db);
  if (last && world.now() - last.checked_at < ROUTE_CHECK_EVERY_SECONDS) return;
  try {
    const routes = await checkLayerswapRoutes(world.rail, world.rail.fetch);
    await writeRouteCheck(world, JSON.stringify(routes), null);
  } catch (error) {
    await writeRouteCheck(world, null, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

export const handleLayerswapRoutes = async (world: RouteCheckWorld): Promise<Response> =>
  Response.json(await routeCheckAnswerOf(world));

async function routeCheckAnswerOf(world: RouteCheckWorld) {
  if (!world.rail) return { rail: false, success: false, checkedAt: null, routes: [], failure: "no_rail" };
  const last = await readRouteCheck(world.db);
  if (!last) return { rail: true, success: false, checkedAt: null, routes: [], failure: "unchecked" };
  const routes: RouteCheck[] = last.routes ? JSON.parse(last.routes) : [];
  const stale = world.now() - last.checked_at > ROUTE_CHECK_STALE_SECONDS;
  const failure = last.failure ?? (stale ? "stale" : null);
  const success = failure === null && routes.every((route) => route.refusal === null);
  return { rail: true, success, checkedAt: last.checked_at, routes, failure };
}

const readRouteCheck = (db: D1Database) =>
  db
    .prepare(`SELECT "checked_at", "routes", "failure" FROM "layerswap_route_check" WHERE "id" = 1`)
    .first<StoredRouteCheck>();

const writeRouteCheck = (world: RouteCheckWorld, routes: string | null, failure: string | null) =>
  world.db
    .prepare(
      `INSERT INTO "layerswap_route_check" ("id", "checked_at", "routes", "failure") VALUES (1, ?1, ?2, ?3)
       ON CONFLICT ("id") DO UPDATE SET "checked_at" = ?1, "routes" = ?2, "failure" = ?3`,
    )
    .bind(world.now(), routes, failure)
    .run();
