import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { RESOURCE_PRECISION, aspects } from "@bibliothecadao/types";

const here = fileURLToPath(new URL(".", import.meta.url));
const heraldTypesSource = readFileSync(join(here, "../../../packages/core/src/sync/herald-http-types.ts"), "utf8");

const loadPublicData = async () => {
  const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom" });
  try {
    const publicData = await server.ssrLoadModule(join(here, "../docs/utils/public-data.ts"));
    const limits = await server.ssrLoadModule(join(here, "../../../packages/core/src/sync/herald-http-limits.ts"));
    return { ...publicData, limits };
  } finally {
    await server.close();
  }
};

const interfaceFields = (source, name) => {
  const match = source.match(new RegExp(`export interface ${name}\\s*\\{([\\s\\S]*?)\\n\\}`));
  assert.ok(match, `expected interface ${name}`);
  return [...match[1].matchAll(/^\s*([a-z_]+)\??:/gm)].map(([, field]) => field);
};

test("/games/:id/stats documents exact HeraldGameStats fields and STATS_CACHE_SECONDS", async () => {
  const { PUBLIC_DATA, PUBLIC_ROUTES, limits } = await loadPublicData();
  const statsRoute = PUBLIC_ROUTES.find((route) => route.path === "/games/:id/stats");
  assert.ok(statsRoute);
  for (const field of interfaceFields(heraldTypesSource, "HeraldGameStats")) {
    assert.ok(statsRoute.returns.includes(field), `stats route returns must name ${field}`);
    assert.ok(PUBLIC_DATA.agentPrompt.includes(field), `agent prompt must name ${field}`);
  }
  assert.ok(statsRoute.returns.includes(`max-age=${limits.STATS_CACHE_SECONDS}`));
  assert.ok(PUBLIC_DATA.agentPrompt.includes(`max-age=${limits.STATS_CACHE_SECONDS}`));
});

test("/games/:id/history documents the HeraldHistoryPage fields and pages by its cursor", async () => {
  const { PUBLIC_ROUTES } = await loadPublicData();
  const historyRoute = PUBLIC_ROUTES.find((route) => route.path === "/games/:id/history");
  assert.ok(historyRoute);
  for (const field of interfaceFields(heraldTypesSource, "HeraldHistoryPage").filter((field) => field !== "owners")) {
    assert.ok(historyRoute.returns.includes(field), `history route returns must name ${field}`);
  }
  assert.ok(historyRoute.params.includes("before=<next_cursor>"));
  assert.equal(historyRoute.params.includes("offset"), false);
});

test("buildAgentPrompt renders dynamically from its route list and shares single-source rules", async () => {
  const { LEADERBOARD_RULE, PUBLIC_DATA, PUBLIC_ROUTES, RATE_ETIQUETTE, SNAPSHOT_MODELS, buildAgentPrompt } =
    await loadPublicData();
  for (const route of PUBLIC_ROUTES) {
    const expectedUrl = route.base === "herald" ? `${PUBLIC_DATA.heraldUrl}${route.path}` : PUBLIC_DATA.rpcUrl;
    assert.ok(PUBLIC_DATA.agentPrompt.includes(`${route.method} ${expectedUrl}`));
    assert.ok(PUBLIC_DATA.routesTable.includes(`${route.method} ${route.path} | `));
  }
  const withoutDays = buildAgentPrompt(PUBLIC_ROUTES.filter((route) => route.path !== "/games/:id/days/:day/ranks"));
  assert.equal(withoutDays.includes("/games/:id/days/:day/ranks"), false);

  for (const model of SNAPSHOT_MODELS) assert.ok(PUBLIC_DATA.agentPrompt.includes(model));
  for (const rule of RATE_ETIQUETTE) assert.ok(PUBLIC_DATA.agentPrompt.includes(rule));
  assert.ok(PUBLIC_DATA.agentPrompt.includes(LEADERBOARD_RULE));
  assert.ok(PUBLIC_DATA.agentPrompt.includes(RESOURCE_PRECISION.toLocaleString("en-US")));
  for (const aspect of aspects) assert.ok(PUBLIC_DATA.agentPrompt.includes(`${aspect.id} = ${aspect.name}`));
});

test("/members documents Glory as the scaled value Herald sends, with the number that unscales it", async () => {
  const { PUBLIC_DATA, PUBLIC_ROUTES } = await loadPublicData();
  const membersRoute = PUBLIC_ROUTES.find((route) => route.path === "/games/:id/aspects/:aspect_id/members");
  assert.ok(membersRoute);
  assert.equal(membersRoute.returns.toLowerCase().includes("unscaled"), false);
  assert.equal(PUBLIC_DATA.agentPrompt.toLowerCase().includes("unscaled"), false);
  assert.ok(membersRoute.returns.includes(RESOURCE_PRECISION.toLocaleString("en-US")));
  assert.ok(PUBLIC_DATA.agentPrompt.includes(BigInt(10 * RESOURCE_PRECISION).toString()));
});
