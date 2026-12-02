export const FIXED_WAIT_RULE = "fixed-wait/no-fixed-wait";

const PLAYTEST_SCRIPTS = [
  "apps/game/scripts/client-playtest/**/*.mjs",
  "apps/game/scripts/run-client-playtest.mjs",
  "apps/game/scripts/run-landing-playtest.mjs",
];

const isFixedWait = (callee) =>
  (callee.type === "Identifier" && ["sleep", "pause", "setTimeout"].includes(callee.name)) ||
  (callee.type === "MemberExpression" && callee.property.type === "Identifier" && callee.property.name === "sleep");

const noFixedWait = {
  create: (context) => ({
    CallExpression(node) {
      if (!isFixedWait(node.callee)) return;
      context.report({
        node,
        message:
          "A fixed wait guesses how long the page takes, and a slower machine fails it: read until what the step needs shows, with readUntil (client-playtest/wait.mjs).",
      });
    },
  }),
};

export const fixedWaitGuardConfigs = [
  {
    files: PLAYTEST_SCRIPTS,
    ignores: ["**/*.test.mjs", "apps/game/scripts/client-playtest/wait.mjs"],
    plugins: { "fixed-wait": { rules: { "no-fixed-wait": noFixedWait } } },
    rules: { [FIXED_WAIT_RULE]: "error" },
  },
];
