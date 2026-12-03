export const FIXED_WAIT_RULE = "fixed-wait/no-fixed-wait";

const PLAYTEST_SCRIPTS = [
  "apps/game/scripts/client-playtest/**/*.mjs",
  "apps/game/scripts/run-client-playtest.mjs",
  "apps/game/scripts/run-landing-playtest.mjs",
];

const TESTS = [
  "apps/game/src/**/*.test.{ts,tsx}",
  "packages/*/src/**/*.test.{ts,tsx}",
  "apps/game/scripts/**/*.test.mjs",
];

const isNamed = (callee, names) =>
  (callee.type === "Identifier" && names.includes(callee.name)) ||
  (callee.type === "MemberExpression" && callee.property.type === "Identifier" && names.includes(callee.property.name));

const isFixedWait = (callee) =>
  (callee.type === "Identifier" && ["sleep", "pause", "setTimeout"].includes(callee.name)) ||
  (callee.type === "MemberExpression" && callee.property.type === "Identifier" && callee.property.name === "sleep");

const statementsOf = (body) =>
  body.type === "BlockStatement"
    ? body.body.flatMap((statement) => (statement.type === "ExpressionStatement" ? [statement.expression] : []))
    : [body];

const resolvesOnATimer = (node) => {
  const [executor] = node.arguments;
  const resolve = executor?.params?.[0];
  if (node.callee.type !== "Identifier" || node.callee.name !== "Promise" || resolve?.type !== "Identifier")
    return false;
  const resolves = (callback) =>
    (callback?.type === "Identifier" && callback.name === resolve.name) ||
    (["ArrowFunctionExpression", "FunctionExpression"].includes(callback?.type) &&
      statementsOf(callback.body).some((call) => call.type === "CallExpression" && resolves(call.callee)));
  return statementsOf(executor.body).some(
    (call) => call.type === "CallExpression" && isNamed(call.callee, ["setTimeout"]) && resolves(call.arguments[0]),
  );
};

const isATest = (filename) => /\.test\.(ts|tsx|mjs)$/.test(filename);

const playtestWaits = (report) => ({
  CallExpression(node) {
    if (isFixedWait(node.callee))
      report(
        node,
        "A fixed wait guesses how long the page takes, and a slower machine fails it: read until what the step needs shows, with readUntil (client-playtest/wait.mjs).",
      );
  },
});

const testWaits = (report) => {
  const message =
    "A promise a timer resolves guesses how long the code under test takes, and a loaded machine outruns the guess: wait for what the test needs, with vi.waitFor on it, its own event, or the fake clock; a mock that never answers is new Promise(() => {}).";
  return {
    NewExpression(node) {
      if (resolvesOnATimer(node)) report(node, message);
    },
    CallExpression(node) {
      if (isNamed(node.callee, ["sleep"]) && node.parent.type === "AwaitExpression") report(node, message);
    },
  };
};

const noFixedWait = {
  create: (context) => {
    const report = (node, message) => context.report({ node, message });
    return isATest(context.filename) ? testWaits(report) : playtestWaits(report);
  },
};

export const fixedWaitGuardConfigs = [
  {
    files: [...PLAYTEST_SCRIPTS, ...TESTS],
    ignores: ["apps/game/scripts/client-playtest/wait.mjs"],
    plugins: { "fixed-wait": { rules: { "no-fixed-wait": noFixedWait } } },
    rules: { [FIXED_WAIT_RULE]: "error" },
  },
];
