import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { findHandWrittenAddresses, isReaderSource, tableRoutes } from "./check-herald-readers.mjs";

const routes = tableRoutes(readFileSync("packages/core/src/sync/herald-routes.ts", "utf8"));
const found = (text) => findHandWrittenAddresses([{ path: "apps/realms/server/a.ts", text }], routes).length;

test("a Herald address written by hand is found however it is built", () => {
  assert.equal(found("fetch(`${shardUrl}/games/${gameId}/snapshot?models=Structure`)"), 1);
  assert.equal(found('new URL("/games", shard.url)'), 1);
  assert.equal(found("readShard(`/games${player}`)"), 1);
  assert.equal(found('fetch("https://herald.test/games/7/days/3/ranks")'), 1);
  assert.equal(found("const path = `/history/story-events?limit=${page}`"), 1);
  assert.equal(found("url.pathname = `${prefix}/games/${gameId}`"), 1);
  assert.equal(found("fetch(`${shardUrl}/manifest`)"), 1);
  assert.equal(found('fetch(shard.url + "/games/" + gameId + "/snapshot?models=Structure")'), 1);
  assert.equal(found("fetch(`${shard.url}/games/${gameId}/${route}`)"), 1);
  assert.equal(found('body(read, target.url + "/health")'), 1);
});

test("a read through the table, another service's health and a deeper path that is no route pass", () => {
  assert.equal(found('readHerald(shard.url, "snapshot", { id: gameId, models })'), 0);
  assert.equal(found("fetch(`${playUrl}/api/value/health`)"), 0);
  assert.equal(found('import { games } from "./games/list"'), 0);
});

test("the co-signer's own files may name /health, and no other Herald route", () => {
  const inCosigner = (text) => findHandWrittenAddresses([{ path: "apps/value-relay/src/cosigner.ts", text }], routes);
  assert.equal(inCosigner('new URL(request.url).pathname === "/health"').length, 0);
  assert.equal(inCosigner("fetch(`${heraldUrl}/manifest`)").length, 1);
});

test("the table, tests and what answers as Herald are not readers", () => {
  assert.equal(isReaderSource("apps/value-relay/src/race-facts.ts"), true);
  assert.equal(isReaderSource("config/deployer/clean/cli/deploy-world.ts"), true);
  assert.equal(isReaderSource("contracts/l3/world-native/scripts/pin-release-classes.ts"), true);
  assert.equal(isReaderSource("packages/core/src/sync/herald-routes.ts"), false);
  assert.equal(isReaderSource("apps/realms/server/identity.test.ts"), false);
  assert.equal(isReaderSource("apps/game/src/lab/game/lab-chain.ts"), false);
});
