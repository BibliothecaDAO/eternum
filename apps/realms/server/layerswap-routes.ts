import { checkLayerswapRoutes, type LayerswapRail, type RouteCheck } from "./layerswap";

const ROUTE_CHECK_EVERY_SECONDS = 600;
const ROUTE_CHECK_STALE_SECONDS = 1_800;

export interface RouteCheckWorld {
  db: D1Database;
  rail: (Pick<LayerswapRail, "apiKey"> & { fetch?: typeof fetch }) | null;
  now: () => number;
}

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

export async function handleLayerswapRoutes(world: RouteCheckWorld): Promise<Response> {
  if (!world.rail) return Response.json({ success: true, checkedAt: null, routes: [], failure: null });
  const last = await readRouteCheck(world.db);
  if (!last) return Response.json({ success: false, checkedAt: null, routes: [], failure: "unchecked" });
  const routes: RouteCheck[] = last.routes ? JSON.parse(last.routes) : [];
  const stale = world.now() - last.checked_at > ROUTE_CHECK_STALE_SECONDS;
  const failure = last.failure ?? (stale ? "stale" : null);
  const success = failure === null && routes.every((route) => route.refusal === null);
  return Response.json({ success, checkedAt: last.checked_at, routes, failure });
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
