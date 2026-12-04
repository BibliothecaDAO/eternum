const SOURCE = "packages/types/src/constants/utils.ts";
const MESSAGE =
  "A resource's raw units per whole one are RESOURCE_PRECISION_BIGINT from @bibliothecadao/types: never written again.";

const isWrittenPrecision = (node) =>
  node.type === "Literal" && typeof node.bigint === "string" && node.bigint.replaceAll("_", "") === "1000000000";

const isBigIntOfPrecision = (node) =>
  node.callee.type === "Identifier" &&
  node.callee.name === "BigInt" &&
  node.arguments[0]?.type === "Identifier" &&
  node.arguments[0].name === "RESOURCE_PRECISION";

const onePrecision = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    Literal(node) {
      if (isWrittenPrecision(node)) context.report({ node, message: MESSAGE });
    },
    CallExpression(node) {
      if (isBigIntOfPrecision(node)) context.report({ node, message: MESSAGE });
    },
  }),
};

export const precisionGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"],
    ignores: [SOURCE],
    plugins: { precision: { rules: { "one-precision": onePrecision } } },
    rules: { "precision/one-precision": "error" },
  },
];
