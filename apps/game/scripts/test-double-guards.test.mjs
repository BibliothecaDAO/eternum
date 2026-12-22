import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import {
  BOUNDARY_EXPORTS,
  FACTORY_IMPORT_RULE,
  TEST_DOUBLE_RULE,
  testDoubleGuardConfigs,
} from "./test-double-guards.mjs";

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
    [
      "the original spread with a call of this repo's own overridden",
      `vi.mock("@/three/utils/utils", async (importOriginal) => ({ ...(await importOriginal()), loadKtx2Texture: vi.fn(), isAddressEqualToAccount: () => true }));`,
    ],
    [
      "a boundary's module with a call beside the boundary overridden",
      `vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({ ...(await importOriginal()), getScopedGameId: () => 1 }));`,
    ],
    [
      "the original spread with nothing overridden",
      `vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({ ...(await importOriginal()) }));`,
    ],
    [
      "a factory that gives a boundary call and a call of this repo's own without loading the module",
      `vi.mock("@/init/bootstrap", () => ({ attachGameClient: vi.fn(), getCachedBootstrappedEntrySession: () => null }));`,
    ],
    ["a factory that returns an object it does not spell out", `vi.mock("@/init/bootstrap", () => fakeBootstrap);`],
    [
      "a factory that gives the repo's own entry flow in place of its boundary call",
      `vi.mock("@/init/bootstrap", () => ({ bootstrapGameForEntryContext: vi.fn() }));`,
    ],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([TEST_DOUBLE_RULE]);
  });

  it.each([
    [
      "the original spread with its network client overridden",
      `vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({ ...(await importOriginal()), identityClient: {} }));`,
    ],
    [
      "a module beside the test, named relatively, with its boundary overridden",
      `vi.mock("../three/utils/utils", async (importOriginal) => ({ ...(await importOriginal()), loadKtx2Texture: vi.fn() }));`,
    ],
    [
      "a workspace package with its Herald read overridden",
      `vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({ ...(await importOriginal()), requireShard: () => ({}) }));`,
    ],
    [
      "the original read through importActual",
      `vi.mock("@/sync/active-game-client", async () => { const actual = await vi.importActual("@/sync/active-game-client"); return { ...actual, requireActiveGameClient: vi.fn() }; });`,
    ],
    [
      "a boundary's module given only its boundary calls, so its own code is never loaded",
      `vi.mock("@/init/bootstrap", () => ({ attachGameClient: vi.fn() }));`,
    ],
    [
      "a boundary's module given only its boundary calls from a block",
      `vi.mock("@/init/bootstrap", async () => { const client = {}; return { attachGameClient: async () => client }; });`,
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

describe("a mock's factory never waits for a module that may read the mock", () => {
  it.each([
    [
      "a module of the repo imported before the mock is made",
      `vi.mock("starknet", async () => { const { held } = await import("./held"); return { RpcProvider: held }; });`,
    ],
    [
      "a module imported inside the object it returns",
      `vi.mock("starknet", async () => ({ RpcProvider: (await import("./held")).held }));`,
    ],
    [
      "an import beside the original's",
      `vi.mock("starknet", async (importOriginal) => { const { held } = await import("./held"); return { ...(await importOriginal()), held }; });`,
    ],
    [
      "an import in a mock made later in the file",
      `vi.doMock("starknet", async () => ({ ...(await import("./held")) }));`,
    ],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([FACTORY_IMPORT_RULE]);
  });

  it.each([
    [
      "the original, typed by its import",
      `vi.mock("starknet", async (importOriginal) => ({ ...(await importOriginal<typeof import("starknet")>()), RpcProvider: vi.fn() }));`,
    ],
    [
      "a module imported at the top and read when the mock is called",
      `import { held } from "./held"; vi.mock("starknet", () => ({ RpcProvider: () => held, get CallData() { return held; } }));`,
    ],
    ["a module named by its import", `vi.mock(import("starknet"), () => ({ RpcProvider: vi.fn() }));`],
  ])("allows %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([]);
  });
});

const packageSources = (name) => {
  const manifest = globSync("{apps,packages}/*/package.json", { cwd: REPO }).find((file) =>
    name.startsWith(JSON.parse(readFileSync(resolve(REPO, file), "utf8")).name),
  );
  return manifest ? globSync(`${dirname(manifest)}/src/**/*.{ts,tsx}`, { cwd: REPO }) : [];
};

const sourcesOf = (id) =>
  id.startsWith("@")
    ? packageSources(id)
    : [".ts", ".tsx", ".mjs", ".js"]
        .map((extension) => id + extension)
        .filter((file) => existsSync(resolve(REPO, file)));

const exportsName = (file, name) =>
  new RegExp(
    `export\\s+(?:declare\\s+)?(?:async\\s+)?(?:const|let|function\\*?|class)\\s+${name}\\b|export\\s*\\{[^}]*\\b${name}\\b`,
  ).test(readFileSync(resolve(REPO, file), "utf8"));

it("names in its boundary table only exports the repo's modules hold", () => {
  const missing = Object.entries(BOUNDARY_EXPORTS).flatMap(([id, names]) =>
    names.filter((name) => !sourcesOf(id).some((file) => exportsName(file, name))).map((name) => `${id} ${name}`),
  );
  expect(Object.keys(BOUNDARY_EXPORTS).length).toBe(25);
  expect(missing).toEqual([]);
});
