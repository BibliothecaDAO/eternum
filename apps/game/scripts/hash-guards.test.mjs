import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { hashGuardConfigs } from "./hash-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...hashGuardConfigs] });

const hits = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  const refused = result.messages.filter((message) => message.fatal || message.severity === 2);
  return [...new Set(refused.map((message) => message.message))];
};

const REFUSAL = expect.stringMatching(/^A Poseidon or Pedersen hash goes through poseidonOf/);

describe("every Poseidon or Pedersen hash goes through the one module that hashes each input once", () => {
  it.each([
    [
      "starknet.js's Poseidon",
      'import { hash } from "starknet";\nexport const id = (a: bigint) => hash.computePoseidonHashOnElements([6n, a]);',
    ],
    [
      "starknet.js's Pedersen chain",
      'import { hash } from "starknet";\nexport const id = (a: bigint) => hash.computeHashOnElements([a]);',
    ],
    [
      "a Pedersen of two",
      'import { hash } from "starknet";\nexport const id = (a: bigint) => hash.computePedersenHash(a, 1n);',
    ],
    [
      "scure's Poseidon",
      'import { poseidonHashMany } from "@scure/starknet";\nexport const id = (a: bigint) => poseidonHashMany([a]);',
    ],
    [
      "a primitive taken out of starknet.js's hash",
      'import { hash } from "starknet";\nconst { computePoseidonHashOnElements } = hash;\nexport const id = (a: bigint) => computePoseidonHashOnElements([6n, a]);',
    ],
    [
      "a primitive named by a string",
      'import { hash } from "starknet";\nexport const id = (a: bigint) => hash["computePoseidonHashOnElements"]([6n, a]);',
    ],
    [
      "the curve's Pedersen",
      'import { ec } from "starknet";\nexport const id = (a: bigint) => ec.starkCurve.pedersen(a, 1n);',
    ],
  ])("refuses %s in the client, in core and in Herald", async (_, source) => {
    for (const path of ["apps/game/src/zz-hash.ts", "packages/core/src/zz-hash.ts", "apps/herald/src/zz-hash.ts"]) {
      expect(await hits(path, source), path).toEqual([REFUSAL]);
    }
  });

  it("passes the hashing module, its callers, a test and the out-of-scope address and signing paths", async () => {
    const primitive =
      'import { hash } from "starknet";\nexport const id = (a: bigint) => hash.computePoseidonHashOnElements([a]);';
    expect(await hits("packages/core/src/utils/hashing.ts", primitive)).toEqual([]);
    expect(await hits("packages/core/src/zz-hash.test.ts", primitive)).toEqual([]);
    expect(await hits("packages/identity/src/zz-hash.ts", primitive)).toEqual([]);
    expect(await hits("packages/value-ledger/src/zz-hash.ts", primitive)).toEqual([]);
    expect(
      await hits(
        "apps/game/src/zz-hash.ts",
        'import { poseidonOf } from "@bibliothecadao/eternum";\nexport const id = (a: bigint) => poseidonOf([6n, a]);',
      ),
    ).toEqual([]);
  });
});
