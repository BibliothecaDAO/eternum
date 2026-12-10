export const MODULE_RESET_RULE = "module-reset/no-reset";

const MESSAGE =
  "vi.resetModules() loads the module graph again inside the test's time, which a full suite's load pushed past 5 s in lab-chain.test.ts: give the test its own file, which gets fresh modules before its clock starts, or reset the state the module exposes.";

const isModuleReset = ({ callee }) =>
  callee.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  callee.object.name === "vi" &&
  callee.property.name === "resetModules";

const noModuleReset = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    CallExpression(node) {
      if (isModuleReset(node)) context.report({ node, message: MESSAGE });
    },
  }),
};

export const moduleResetGuardConfigs = [
  {
    files: ["apps/game/**/*.{ts,tsx,mjs,js}"],
    plugins: { "module-reset": { rules: { "no-reset": noModuleReset } } },
    rules: { [MODULE_RESET_RULE]: "error" },
  },
];
