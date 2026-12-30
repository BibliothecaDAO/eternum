import { ASSET_CHECK_FILES } from "../vitest.assets.files.ts";

export const CHILD_PROCESS_RULE = "child-process/asset-checks-only";

const MESSAGE =
  "A main-suite test file is budgeted by the CPU of its own worker, which a child process escapes: a test that starts a process is an asset check (vitest.assets.files.ts).";

const CHILD_PROCESS = /^(node:)?child_process$/;

const assetChecksOnly = {
  meta: { type: "problem", schema: [] },
  create: (context) => {
    const check = (node, source) => {
      if (typeof source?.value === "string" && CHILD_PROCESS.test(source.value))
        context.report({ node, message: MESSAGE });
    };
    return {
      ImportDeclaration: (node) => check(node, node.source),
      ImportExpression: (node) => check(node, node.source),
    };
  },
};

export const childProcessGuardConfigs = [
  {
    files: ["apps/game/**/*.test.{ts,tsx,mts,js,mjs}", "apps/game/src/**/*.{ts,tsx}"],
    ignores: ["apps/game/node_modules/**", ...ASSET_CHECK_FILES.map((file) => `apps/game/${file}`)],
    plugins: { "child-process": { rules: { "asset-checks-only": assetChecksOnly } } },
    rules: { [CHILD_PROCESS_RULE]: "error" },
  },
];
