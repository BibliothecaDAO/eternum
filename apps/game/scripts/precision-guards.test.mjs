import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { precisionGuardConfigs } from "./precision-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...precisionGuardConfigs] });

const hits = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.filter((message) => message.fatal || message.severity === 2).map((message) => message.message);
};

const REFUSAL = expect.stringMatching(/^A resource's raw units per whole one are RESOURCE_PRECISION_BIGINT/);

describe("a resource's precision is written once, in @bibliothecadao/types", () => {
  it.each([
    ["a literal with separators", "export const unit = 1_000_000_000n;"],
    ["a literal without separators", "export const unit = 1000000000n;"],
    [
      "the number turned into a bigint",
      'import { RESOURCE_PRECISION } from "@bibliothecadao/types";\nexport const unit = BigInt(RESOURCE_PRECISION);',
    ],
  ])("refuses %s in the client and in a package", async (_, source) => {
    expect(await hits("apps/game/src/zz-precision-fixture.ts", source)).toEqual([REFUSAL]);
    expect(await hits("packages/core/src/zz-precision-fixture.ts", source)).toEqual([REFUSAL]);
  });

  it("passes the shared constant, other bigints and the source that defines it", async () => {
    const source =
      'import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";\nexport const lords = 10n ** 18n * RESOURCE_PRECISION_BIGINT;\nexport const id = 100000000n;';
    expect(await hits("apps/game/src/zz-precision-fixture.ts", source)).toEqual([]);
    expect(
      await hits(
        "packages/types/src/constants/utils.ts",
        "export const RESOURCE_PRECISION_BIGINT = BigInt(RESOURCE_PRECISION);",
      ),
    ).toEqual([]);
  });
});
