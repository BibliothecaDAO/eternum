import { expect, test } from "bun:test";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shortString } from "starknet";
import environments from "../../first/environments.json";
import { assertLoadable, assertTestGame, deviceOf, readOrCreateSeed } from "./target";

const chainOf = (name: string) => shortString.encodeShortString(name);

test("the load test refuses production", () => {
  expect(() => assertLoadable(chainOf(environments.production.chainName))).toThrow("never on chain");
  expect(() => assertLoadable(chainOf(environments.dev.chainName))).not.toThrow();
});

test("the load test plays a sped-up game in play, never a season for players", () => {
  const game = { mode: "frontier", status: "Live", dev_mode_on: true } as const;
  expect(() => assertTestGame(2, game)).not.toThrow();
  expect(() => assertTestGame(1, { ...game, dev_mode_on: false })).toThrow("a season for players");
  expect(() => assertTestGame(2, { ...game, status: "Settled" })).toThrow("not a Frontier game in play");
  expect(() => assertTestGame(3, undefined)).toThrow("not a Frontier game in play");
});

test("a second start plays the same accounts from a seed only its owner reads", () => {
  const path = join(mkdtempSync(join(tmpdir(), "load-")), "seed");
  const seed = readOrCreateSeed(path);
  expect(readOrCreateSeed(path)).toBe(seed);
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(deviceOf(seed, 7).publicKey).toBe(deviceOf(seed, 7).publicKey);
  expect(deviceOf(seed, 7).publicKey).not.toBe(deviceOf(seed, 8).publicKey);
});
