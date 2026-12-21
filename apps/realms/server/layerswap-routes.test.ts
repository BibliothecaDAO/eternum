import { LAYERSWAP_SOURCES } from "@realms-world/chain";
import { expect, it } from "vitest";

import { checkLayerswapRoutesWhenDue, handleLayerswapRoutes, type RouteCheckWorld } from "./layerswap-routes";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const NOW = 2_000_000;
const listedNetworks = [...new Set(LAYERSWAP_SOURCES.map((source) => source.network))].map((name) => ({
  name,
  node_url: "https://node.test",
  tokens: LAYERSWAP_SOURCES.filter((source) => source.network === name).map((source) => ({
    symbol: source.token,
    contract: null,
    decimals: 6,
    price_in_usd: 1,
    precision: 2,
    supports_gasless_deposit: true,
  })),
}));

const routeCheck = async (layerswap: { down: boolean; refused: (typeof LAYERSWAP_SOURCES)[number] | null }) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  const clock = { now: NOW };
  const asked: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    asked.push(url.pathname);
    if (layerswap.down) return new Response("maintenance", { status: 503 });
    if (url.pathname.endsWith("/networks")) return Response.json({ data: listedNetworks, error: null });
    const refused = layerswap.refused;
    if (
      refused &&
      url.searchParams.get("source_network") === refused.network &&
      url.searchParams.get("source_token") === refused.token
    )
      return Response.json({ data: null, error: { code: "ROUTE_NOT_FOUND_ERROR" } }, { status: 404 });
    return Response.json({ data: { quote: {} }, error: null });
  }) as typeof globalThis.fetch;
  const world: RouteCheckWorld = { db, rail: { apiKey: "key", fetch }, now: () => clock.now };
  const health = async (of = world) => (await handleLayerswapRoutes(of)).json();
  return { world, clock, asked, health };
};

it("checks every source's route at most every ten minutes from the cron and answers the health check from the last check alone, down while a source is refused", async () => {
  const [refused] = LAYERSWAP_SOURCES;
  const { world, clock, asked, health } = await routeCheck({ down: false, refused });
  expect(await health()).toEqual({ rail: true, success: false, checkedAt: null, routes: [], failure: "unchecked" });

  await checkLayerswapRoutesWhenDue(world);
  expect(asked).toHaveLength(1 + LAYERSWAP_SOURCES.length);
  const routes = LAYERSWAP_SOURCES.map((source) => ({
    network: source.network,
    token: source.token,
    refusal: source === refused ? "ROUTE_NOT_FOUND_ERROR" : null,
  }));
  expect(await health()).toEqual({ rail: true, success: false, checkedAt: NOW, routes, failure: null });
  expect(asked).toHaveLength(1 + LAYERSWAP_SOURCES.length);

  clock.now = NOW + 599;
  await checkLayerswapRoutesWhenDue(world);
  expect(asked).toHaveLength(1 + LAYERSWAP_SOURCES.length);
  clock.now = NOW + 600;
  await checkLayerswapRoutesWhenDue(world);
  expect(asked).toHaveLength(2 * (1 + LAYERSWAP_SOURCES.length));
  expect(await health()).toEqual({ rail: true, success: false, checkedAt: NOW + 600, routes, failure: null });
});

it("reads up once every route passes, and down again on a check Layerswap could not answer or an answer older than half an hour", async () => {
  const passing = await routeCheck({ down: false, refused: null });
  await checkLayerswapRoutesWhenDue(passing.world);
  expect(await passing.health()).toMatchObject({ success: true, checkedAt: NOW, failure: null });
  passing.clock.now = NOW + 1_801;
  expect(await passing.health()).toMatchObject({ success: false, checkedAt: NOW, failure: "stale" });

  const down = await routeCheck({ down: true, refused: null });
  await expect(checkLayerswapRoutesWhenDue(down.world)).rejects.toThrow("layerswap_http_503");
  expect(await down.health()).toEqual({
    rail: true,
    success: false,
    checkedAt: NOW,
    routes: [],
    failure: "layerswap_http_503",
  });
});

it("asks Layerswap nothing where the shop has no Layerswap rail, and says so rather than reading up", async () => {
  const { world, asked, health } = await routeCheck({ down: false, refused: null });
  const railless = { ...world, rail: null };
  await checkLayerswapRoutesWhenDue(railless);
  expect(asked).toEqual([]);
  expect(await health(railless)).toEqual({
    rail: false,
    success: false,
    checkedAt: null,
    routes: [],
    failure: "no_rail",
  });
});
