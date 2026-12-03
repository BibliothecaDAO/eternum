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

const isViCall = (node, name) =>
  node?.type === "CallExpression" &&
  node.callee.type === "MemberExpression" &&
  node.callee.object.type === "Identifier" &&
  node.callee.object.name === "vi" &&
  node.callee.property.type === "Identifier" &&
  node.callee.property.name === name;

const optionOf = (call, name) => call.arguments[0]?.properties?.find((property) => property.key?.name === name)?.value;

const fakesTimers = (call) => {
  const toFake = optionOf(call, "toFake");
  const fakesSetTimeout =
    toFake?.type !== "ArrayExpression" || toFake.elements.some((element) => element?.value === "setTimeout");
  return fakesSetTimeout && optionOf(call, "shouldAdvanceTime")?.value !== true;
};

const clockSetBy = (statement) => {
  const call = statement.type === "ExpressionStatement" ? statement.expression : null;
  if (isViCall(call, "useFakeTimers")) return fakesTimers(call) ? "fake" : "real";
  if (isViCall(call, "useRealTimers")) return "real";
  return null;
};

const fakeClockBeforeEach = (statement) => {
  const call = statement.type === "ExpressionStatement" ? statement.expression : null;
  if (call?.type !== "CallExpression" || !isNamed(call.callee, ["beforeEach"])) return false;
  const body = call.arguments[0]?.body;
  const statements = body?.type === "BlockStatement" ? body.body : [{ type: "ExpressionStatement", expression: body }];
  return statements.some((each) => clockSetBy(each) === "fake");
};

const ancestorsOf = (node) => (node.parent ? [node.parent, ...ancestorsOf(node.parent)] : []);

const isTestCall = (call) =>
  call?.type === "CallExpression" &&
  (isNamed(call.callee, ["it", "test"]) ||
    (call.callee.type === "CallExpression" &&
      call.callee.callee.type === "MemberExpression" &&
      isNamed(call.callee.callee.object, ["it", "test"])));

const endsATest = (statement) =>
  statement.parent.type === "BlockStatement" &&
  statement.parent.body.at(-1) === statement &&
  isTestCall(statement.parent.parent?.parent);

const isCleanup = (call) =>
  (call.parent.type === "ExpressionStatement" && endsATest(call.parent)) ||
  ancestorsOf(call).some((node) => node.type === "CallExpression" && isNamed(node.callee, ["afterEach"]));

const setsTheRealClock = (call) =>
  (isViCall(call, "useRealTimers") || (isViCall(call, "useFakeTimers") && !fakesTimers(call))) && !isCleanup(call);

const realClockAfter = (statements, from) =>
  statements
    .slice(from + 1)
    .some((statement) => statement.type === "ExpressionStatement" && setsTheRealClock(statement.expression));

const clockOfBlock = (statements, upTo, realClockInTheFile) => {
  const set = statements.slice(0, upTo).map(clockSetBy).filter(Boolean).at(-1);
  if (set === "fake") return realClockAfter(statements, upTo) ? "real" : "fake";
  if (set) return set;
  if (!statements.some(fakeClockBeforeEach)) return null;
  return realClockInTheFile ? "real" : "fake";
};

const isOnAFakeClock = (node, realClockInTheFile) => {
  for (let child = node, block = node.parent; block; child = block, block = block.parent) {
    if (block.type !== "BlockStatement" && block.type !== "Program") continue;
    const clock = clockOfBlock(block.body, block.body.indexOf(child), realClockInTheFile);
    if (clock) return clock === "fake";
  }
  return false;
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
  const timers = [];
  let realClockInTheFile = false;
  return {
    NewExpression(node) {
      if (resolvesOnATimer(node)) timers.push(node);
    },
    CallExpression(node) {
      if (isNamed(node.callee, ["sleep"]) && node.parent.type === "AwaitExpression") report(node, message);
      if (setsTheRealClock(node)) realClockInTheFile = true;
    },
    "Program:exit"() {
      timers.filter((node) => !isOnAFakeClock(node, realClockInTheFile)).forEach((node) => report(node, message));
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
