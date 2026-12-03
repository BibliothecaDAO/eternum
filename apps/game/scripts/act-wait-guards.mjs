export const ACT_WAIT_RULE = "act-wait/no-wait-inside-act";

const SOURCES = ["apps/game/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"];

const isNamed = (callee, names) =>
  (callee.type === "Identifier" && names.includes(callee.name)) ||
  (callee.type === "MemberExpression" && callee.property.type === "Identifier" && names.includes(callee.property.name));

const isActCallback = (node, child) =>
  node.type === "CallExpression" && isNamed(node.callee, ["act"]) && node.arguments.includes(child);

const MESSAGE =
  "A wait inside act never sees a render: React holds every render until the act callback returns, so a wait on the page can only time out. Wait outside act, with vi.waitFor on what the page shows, or for state React does not draw with stateSettles (@/testing/settles).";

const noWaitInsideAct = {
  create: (context) => ({
    CallExpression(node) {
      if (!isNamed(node.callee, ["waitFor", "waitUntil"])) return;
      const ancestors = context.sourceCode.getAncestors(node);
      const insideAct = ancestors.some((ancestor, index) => isActCallback(ancestor, ancestors[index + 1]));
      if (insideAct) context.report({ node, message: MESSAGE });
    },
  }),
};

export const actWaitGuardConfigs = [
  {
    files: SOURCES,
    ignores: ["apps/game/src/testing/settles.ts"],
    plugins: { "act-wait": { rules: { "no-wait-inside-act": noWaitInsideAct } } },
    rules: { [ACT_WAIT_RULE]: "error" },
  },
];
