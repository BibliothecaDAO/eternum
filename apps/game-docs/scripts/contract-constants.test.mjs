import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const app = fileURLToPath(new URL("..", import.meta.url));
const source = (file) => readFileSync(join(app, "../../contracts/l3/world-native/src", file), "utf8");

test("every copied contract constant still reads as its Cairo line says", async () => {
  const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom" });
  try {
    const { CONTRACT_LINES } = await server.ssrLoadModule(
      join(app, "../../packages/types/src/constants/contract-constants.ts"),
    );
    for (const { key, file, source: line, value } of CONTRACT_LINES) {
      assert.ok(source(file).includes(line), `${key}: ${file} no longer holds "${line}"`);
      assert.ok(line.includes(String(value)), `${key}: ${value} is not the value "${line}" states`);
    }
  } finally {
    await server.close();
  }
});

test("depthRewardPercent matches expeditions.cairo depth_reward", async () => {
  const match = source("expeditions.cairo").match(
    /pub fn depth_reward\(amount: u128, depth: u8\) -> u128 \{\s*amount \* \((\d+) \+ depth\.into\(\)\) \/ (\d+)\s*\}/,
  );
  assert.ok(match, "expeditions.cairo depth_reward formula changed");
  const base = Number(match[1]);
  const divisor = Number(match[2]);
  const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom" });
  try {
    const { depthRewardPercent } = await server.ssrLoadModule(join(app, "docs/utils/contract-constants.ts"));
    for (const depth of [0, 1, 2]) {
      assert.equal(depthRewardPercent(depth), Math.round(((base + depth) / divisor) * 100));
    }
  } finally {
    await server.close();
  }
});
