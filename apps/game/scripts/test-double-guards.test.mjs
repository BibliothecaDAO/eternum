import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { TEST_DOUBLE_RULE, testDoubleGuardConfigs } from "./test-double-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: testDoubleGuardConfigs });

const rulesHit = async (source) => {
  const [result] = await guard.lintText(source, {
    filePath: resolve(REPO, "apps/game/src/shell/zz-guard-fixture.test.ts"),
  });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a test runs this repo's modules, faking only the boundary", () => {
  it.each([
    ["a relative module replaced by a factory", `vi.mock("./season", () => ({ readSeason: vi.fn() }));`],
    [
      "an aliased module replaced by a factory",
      `vi.mock("@/hooks/context/game-context", () => ({ useGame: () => 1 }));`,
    ],
    [
      "a workspace package replaced by a factory",
      `vi.mock("@bibliothecadao/eternum", () => ({ getEntityName: vi.fn() }));`,
    ],
    ["a workspace package's entry replaced", `vi.mock("@realms-world/value-ledger/shard", () => ({}));`],
    ["a module automocked", `vi.mock("@/sync/fact-views");`],
    ["a module replaced later in the file", `vi.doMock("./season", () => ({ readSeason: vi.fn() }));`],
    [
      "a factory that reads the original but returns its own object",
      `vi.mock("./season", async (importOriginal) => { await importOriginal(); return { readSeason: vi.fn() }; });`,
    ],
    ["a module named by its import", `vi.mock(import("./season"), () => ({ readSeason: vi.fn() }));`],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([TEST_DOUBLE_RULE]);
  });

  it.each([
    [
      "the original spread with one call overridden",
      `vi.mock("./season", async (importOriginal) => ({ ...(await importOriginal()), readSeason: vi.fn() }));`,
    ],
    [
      "the original read through importActual",
      `vi.mock("@/sync/fact-views", async () => { const actual = await vi.importActual("@/sync/fact-views"); return { ...actual, read: vi.fn() }; });`,
    ],
    ["every call spied on, the original kept", `vi.mock("./season", { spy: true });`],
    ["a third-party SDK", `vi.mock("starknet", () => ({ RpcProvider: vi.fn() }));`],
    ["the Workers runtime", `vi.mock("cloudflare:workers", () => ({ env: {} }));`],
    ["the host's processes", `vi.mock("node:child_process", () => ({ spawn: vi.fn() }));`],
    ["the renderer", `vi.mock("three/webgpu", () => ({ WebGPURenderer: vi.fn() }));`],
  ])("allows %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([]);
  });
});
