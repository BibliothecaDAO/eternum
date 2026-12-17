export const LATE_IMPORT_RULE = "late-import/through-late-loads";

const RUN_BY_THE_ICON_RENDERER_ALONE = ["apps/game/src/ui/features/debug/kit-lab/render-model.ts"];

const MESSAGE =
  "A module loaded after start goes through lateLoads.load (or lazyComponent): a test file waits for those loads before it ends, and a load still fetching then times out on the next file's worker.";

const isLoader = (callee) =>
  (callee.type === "Identifier" && callee.name === "lazyComponent") ||
  (callee.type === "MemberExpression" &&
    callee.object.type === "Identifier" &&
    callee.object.name === "lateLoads" &&
    callee.property.type === "Identifier" &&
    callee.property.name === "load");

const isLoaderArgument = (node) => {
  const load = node.parent;
  const call = load?.parent;
  return (
    load?.type === "ArrowFunctionExpression" &&
    load.body === node &&
    call?.type === "CallExpression" &&
    call.arguments[0] === load &&
    isLoader(call.callee)
  );
};

const throughLateLoads = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    ImportExpression(node) {
      if (!isLoaderArgument(node)) context.report({ node, message: MESSAGE });
    },
  }),
};

export const lateImportGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", ...RUN_BY_THE_ICON_RENDERER_ALONE],
    plugins: { "late-import": { rules: { "through-late-loads": throughLateLoads } } },
    rules: { [LATE_IMPORT_RULE]: "error" },
  },
];
