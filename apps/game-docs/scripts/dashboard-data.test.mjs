import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createServer } from "vite";

const app = fileURLToPath(new URL("..", import.meta.url));
const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom" });
const mod = await server.ssrLoadModule(join(app, "docs/utils/dashboard-data.ts"));
const { ASPECT_HEX } = await server.ssrLoadModule(join(app, "../game/src/tokens.ts"));
const { words } = await server.ssrLoadModule(join(app, "../game/src/ui/design-system/kit/words.ts"));
const { sharedWords } = await server.ssrLoadModule(join(app, "../../packages/types/src/words/table.ts"));
await server.close();

const devRelease = JSON.parse(readFileSync(join(app, "../../deploy/release/dev.json"), "utf8"));
const productionRelease = JSON.parse(readFileSync(join(app, "../../deploy/release/production.json"), "utf8"));
const environments = JSON.parse(readFileSync(join(app, "../../deploy/first/environments.json"), "utf8"));

const {
  DASHBOARD_CACHE_TTL_MS,
  DASHBOARD_CONFIG,
  aggregateActivityByDay,
  aggregateRealmsByUtcDay,
  dashboardOriginsFor,
  formatShortAddress,
  loadDashboardData,
  pickDefaultGame,
  topGloryByAspect,
  readCachedDashboard,
  summarizeRevenue,
  summarizeSnapshot,
  writeCachedDashboard,
} = mod;

test("dashboardOriginsFor resolves dev and production origins and derives Aspect colours from ASPECT_HEX", () => {
  assert.deepEqual(dashboardOriginsFor("production"), {
    heraldUrl: productionRelease.public_herald_url,
    rpcUrl: productionRelease.public_rpc_url,
    identityOrigin: environments.production.origin,
  });
  for (const env of ["staging", undefined]) {
    assert.deepEqual(dashboardOriginsFor(env), {
      heraldUrl: devRelease.public_herald_url,
      rpcUrl: devRelease.public_rpc_url,
      identityOrigin: environments.dev.origin,
    });
  }
  for (const aspect of DASHBOARD_CONFIG.aspects) {
    assert.equal(aspect.color, ASPECT_HEX[aspect.id]);
  }
});

test("pickDefaultGame prefers Season 1 over testnet and falls back to active testnet", () => {
  const testnet = { game_id: 1, name: "testnet-1795521600", status: "Live" };
  const season = { game_id: 2, name: "frontier-1796212800", status: "Registration" };
  assert.equal(pickDefaultGame([testnet]).game_id, 1);
  assert.equal(pickDefaultGame([testnet, season]).game_id, 2);
  assert.equal(pickDefaultGame([]), null);
});

test("1-hour dashboard cache returns fresh entries and expires at TTL", () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
  const payload = { fetchedAt: 1_000_000, complete: true, gameId: 1 };
  writeCachedDashboard(storage, 1, payload);
  assert.deepEqual(readCachedDashboard(storage, 1, 1_000_000 + DASHBOARD_CACHE_TTL_MS - 1), payload);
  assert.equal(readCachedDashboard(storage, 1, 1_000_000 + DASHBOARD_CACHE_TTL_MS), null);

  map.clear();
  writeCachedDashboard(storage, 1, { fetchedAt: 1_000_000, complete: false, gameId: 1 });
  assert.equal(readCachedDashboard(storage, 1, 1_000_000), null);
});

test("activity and realm history aggregate by Frontier day and UTC day", () => {
  const activity = aggregateActivityByDay([
    { value: { day: "0x0", active: "0x5" } },
    { value: { day: "0x0", active: "0x3" } },
    { value: { day: "0x1", active: "0xa" } },
  ]);
  assert.deepEqual(activity, [
    { key: "0", label: "Day 1", value: 8 },
    { key: "1", label: "Day 2", value: 10 },
  ]);

  const realms = aggregateRealmsByUtcDay([
    { value: { timestamp: "0x6b057cca" } },
    { value: { timestamp: "0x6b057ccb" } },
  ]);
  assert.equal(realms.length, 1);
  assert.equal(realms[0].key, "2026-11-24");
  assert.equal(realms[0].value, 2);
});

test("summarizeSnapshot counts armies, Deep sites, Seals, and active World Banes", () => {
  const summary = summarizeSnapshot(
    [
      { model: "AspectActivity", rows: [{ key: "1", value: { day: "0x3", active: "0x4" } }] },
      {
        model: "ExplorerTroops",
        rows: [
          { key: "1", value: {} },
          { key: "2", value: {} },
          { key: "3", value: {} },
        ],
      },
      { model: "DeepArmy", rows: [{ key: "1", value: {} }] },
      {
        model: "DeepSite",
        rows: [
          { key: "1", value: {} },
          { key: "2", value: {} },
        ],
      },
      { model: "Seal", rows: [{ key: "1", value: {} }] },
      {
        model: "PackClaimed",
        rows: [
          { key: "1", value: { pack_id: "Welcome", claimed: true } },
          { key: "2", value: { pack_id: "Welcome", claimed: false } },
          { key: "3", value: { pack_id: "Expedition", claimed: true } },
        ],
      },
      {
        model: "BoonDay",
        rows: [
          { key: "1", value: { day: "0x3", boon: "Worker", banes: [] } },
          { key: "2", value: { day: "0x3", boon: null, banes: [{ kind: "Worker", sender: "0x1" }] } },
          { key: "3", value: { day: "0x2", boon: null, banes: [{ kind: "Hunter", sender: "0x1" }] } },
        ],
      },
    ],
    3,
  );
  assert.equal(summary.totalArmies, 3);
  assert.equal(summary.deepArmies, 1);
  assert.equal(summary.expeditionArmies, 2);
  assert.equal(summary.deepSites, 2);
  assert.equal(summary.seals, 1);
  assert.equal(summary.welcomePacksClaimed, 1);
  assert.equal(summary.activeBanes, 1);
  assert.equal(summary.activeToday, 4);
});

const paidRevenue = {
  game: 1,
  paid: { count: 3, cents: 2_497, payers: 2 },
  days: [
    { day: "2026-12-02", count: 2, cents: 1_998 },
    { day: "2026-12-03", count: 1, cents: 499 },
  ],
  rails: [
    { rail: "solana", count: 1, cents: 499 },
    { rail: "starknet", count: 2, cents: 1_998 },
    { rail: "stripe", count: 1, cents: 999 },
  ],
  items: [
    { item: "gift", count: 1, cents: 999 },
    { item: "pack", count: 1, cents: 499 },
    { item: "seal", count: 1, cents: 999 },
  ],
};

test("summarizeRevenue keeps the public route's dollars and names each rail and item as the shop does", () => {
  assert.deepEqual(summarizeRevenue(paidRevenue), {
    paid: { count: 3, cents: 2_497, payers: 2 },
    centsByUtcDay: [
      { key: "2026-12-02", label: "Dec 2", value: 1_998 },
      { key: "2026-12-03", label: "Dec 3", value: 499 },
    ],
    byRail: [
      { key: "solana", label: words.fragmentsPage.rails.solana, count: 1, cents: 499 },
      { key: "starknet", label: words.fragmentsPage.rails.starknet, count: 2, cents: 1_998 },
      { key: "stripe", label: words.fragmentsPage.rails.stripe, count: 1, cents: 999 },
    ],
    byItem: [
      { key: "gift", label: words.shop.giftsHeading, count: 1, cents: 999 },
      { key: "pack", label: words.shop.tabs.packs, count: 1, cents: 499 },
      { key: "seal", label: sharedWords.ancientSeal.one, count: 1, cents: 999 },
    ],
  });
});

test("loadDashboardData combines Herald, stats, accounts, profiles, and RPC with graceful fallbacks", async () => {
  const game = {
    game_id: 1,
    name: "testnet-1795521600",
    mode: "frontier",
    status: "Live",
    day_index: 0,
    player_count: 2,
    settled_realms_count: 2,
    aspect_members: { 1: 1, 2: 1, 3: 0, 4: 0 },
    aspect_race: { finish_height: 10000, season_days: 50, heights: { 1: 200, 2: 0, 3: 0, 4: 0 } },
  };
  const owner = "0x57b9e20b749d8fa23967c0621bccd56ad781984f6620b08a25cda35acb4340";
  const historyReads = [];
  const fetcher = async (url) => {
    if (url.endsWith("/games/1/stats")) {
      return {
        ok: true,
        json: async () => ({
          game_id: "1",
          players: 2,
          realms: 2,
          tiles_explored: 17,
          battles: 11,
          transactions: { total: 42, days: [{ day: "2026-11-24", transactions: 42 }] },
        }),
      };
    }
    if (url.endsWith("/api/stats/accounts")) {
      return { ok: true, json: async () => ({ accounts: 99 }) };
    }
    if (url.endsWith("/api/stats/revenue?game=1")) {
      return { ok: true, json: async () => paidRevenue };
    }
    if (url.includes("/api/profiles")) {
      return { ok: true, json: async () => ({ profiles: { [owner]: { name: "Nexonik" } } }) };
    }
    if (url.includes("/snapshot?")) {
      return { ok: true, json: async () => ({ confirmed_block: 500, models: [] }) };
    }
    if (url.includes("/aspects/1/members")) {
      return {
        ok: true,
        json: async () => ({ members: [{ rank: 1, entity_id: "1", realm_id: 2077, owner, glory: "150" }] }),
      };
    }
    if (url.includes("/aspects/")) {
      return { ok: true, json: async () => ({ members: [] }) };
    }
    if (url.includes("/history?")) {
      historyReads.push(url);
      const realm = (timestamp) => ({ value: { owner, timestamp: `0x${timestamp.toString(16)}` } });
      return url.includes("&before=")
        ? { ok: true, json: async () => ({ next_cursor: null, items: [realm(1_795_521_600)] }) }
        : {
            ok: true,
            json: async () => ({ next_cursor: "9:0:1", items: [realm(1_795_608_000), realm(1_795_608_001)] }),
          };
    }
    return { ok: true, json: async () => ({ result: { block_number: 501, transactions: ["0x1"] } }) };
  };

  const result = await loadDashboardData(game, 499, fetcher, 123456);
  assert.equal(result.complete, true);
  assert.equal(result.confirmedBlock, 500);
  assert.equal(result.latestBlock, 501);
  assert.equal(result.latestBlockTxs, 1);
  assert.equal(result.signedInAccounts, 99);
  assert.equal(result.playerActionsTotal, 42);
  assert.equal(result.battles, 11);
  assert.equal(result.tilesExplored, 17);
  assert.equal(result.realmsCreatedTotal, 3);
  assert.deepEqual(
    result.realmsByUtcDay.map(({ key, value }) => [key, value]),
    [
      ["2026-11-24", 1],
      ["2026-11-25", 2],
    ],
  );
  assert.deepEqual(
    historyReads.map((url) => new URL(url).searchParams.get("before")),
    [null, "9:0:1"],
  );
  assert.equal(result.actionsByUtcDay[0].value, 42);
  assert.equal(result.topGlory[0].displayName, "Nexonik");
  assert.deepEqual(result.revenue, summarizeRevenue(paidRevenue));
  assert.equal(formatShortAddress(owner), "0x57b9…4340");
});

test("a finished game's figures come from its review, and what the review holds in part is not shown", async () => {
  const game = { game_id: 1, name: "testnet-1795521600", mode: "frontier", status: "Settled", player_count: 2 };
  const rows = (count, value) => Array.from({ length: count }, (_, index) => ({ key: String(index), value }));
  const review = {
    confirmed_block: 500,
    models: [
      { model: "AspectActivity", rows: rows(1, { day: "0x3", active: "0x4" }) },
      { model: "ExplorerTroops", rows: rows(1, {}) },
      { model: "DeepArmy", rows: rows(2, {}) },
      { model: "DeepSite", rows: rows(13, {}) },
      { model: "Seal", rows: rows(5, {}) },
      { model: "PackClaimed", rows: [] },
      { model: "BoonDay", rows: [] },
      { model: "Structure", rows: rows(1, {}) },
    ],
  };
  const fetcher = async (url) => {
    if (url.includes("/games/1/snapshot?")) {
      return { ok: false, status: 409, json: async () => ({ error: "game_finalized" }) };
    }
    if (url.endsWith("/games/1/review/snapshot")) return { ok: true, status: 200, json: async () => review };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const { activeToday, deepArmies, deepSites, seals, totalArmies, expeditionArmies, welcomePacksClaimed } =
    await loadDashboardData(game, 499, fetcher, 123456);
  assert.deepEqual(
    { activeToday, deepArmies, deepSites, seals },
    { activeToday: 4, deepArmies: 2, deepSites: 13, seals: 5 },
  );
  assert.deepEqual([totalArmies, expeditionArmies, welcomePacksClaimed], [null, null, null]);
});

test("failed Herald reads return null instead of silent zeros and are never cached", async () => {
  const game = {
    game_id: 1,
    name: "testnet-1795521600",
    mode: "frontier",
    status: "Live",
    day_index: 0,
    player_count: 2,
    settled_realms_count: 7,
    aspect_members: { 1: 1, 2: 1, 3: 0, 4: 0 },
    aspect_race: { finish_height: 10000, season_days: 50, heights: { 1: 200, 2: 0, 3: 0, 4: 0 } },
  };
  const failingFetcher = async () => ({ ok: false, json: async () => ({}) });
  const degraded = await loadDashboardData(game, 499, failingFetcher, 123456);
  assert.equal(degraded.complete, false);
  assert.equal(degraded.seals, null);
  assert.equal(degraded.activeToday, null);
  assert.equal(degraded.tilesExplored, null);
  assert.equal(degraded.battles, null);
  assert.equal(degraded.realmsCreatedTotal, null);
  assert.equal(degraded.totalArmies, null);
  assert.equal(degraded.activityByDay, null);
  assert.equal(degraded.realmsByUtcDay, null);
  assert.equal(degraded.actionsByUtcDay, null);
  assert.equal(degraded.topGlory, null);
  assert.equal(degraded.revenue, null);
  assert.equal(degraded.welcomePacksClaimed, null);
  for (const standing of degraded.aspectStandings) {
    assert.equal(standing.gloryTotal, null);
  }
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  writeCachedDashboard(storage, 1, degraded);
  assert.equal(map.size, 0);
});

test("the leaderboard groups each Aspect's ranked members under it, in the order the rows arrive", () => {
  const row = (aspectId, rank) => ({ aspectId, rank });
  assert.deepEqual(topGloryByAspect([row(1, 1), row(1, 2), row(3, 1), row(3, 2), row(3, 3)]), [
    [row(1, 1), row(1, 2)],
    [row(3, 1), row(3, 2), row(3, 3)],
  ]);
  assert.deepEqual(topGloryByAspect([]), []);
});
