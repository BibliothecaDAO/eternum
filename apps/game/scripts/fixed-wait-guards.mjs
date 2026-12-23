import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EVERY_TEST } from "./vacuous-check-guards.mjs";

export const FIXED_WAIT_RULE = "fixed-wait/no-fixed-wait";
export const WATCH_WINDOW_RULE = "fixed-wait/watch-window";
export const SLEEP_CALLS = ["sleep", "pause", "setTimeout"];

const SCRIPTS = ["apps/game/scripts/**/*.{js,mjs}"];

const isNamed = (callee, names) =>
  (callee.type === "Identifier" && names.includes(callee.name)) ||
  (callee.type === "MemberExpression" && callee.property.type === "Identifier" && names.includes(callee.property.name));

const isFixedWait = (callee) =>
  (callee.type === "Identifier" && SLEEP_CALLS.includes(callee.name)) ||
  (callee.type === "MemberExpression" &&
    callee.property.type === "Identifier" &&
    ["sleep", "waitForTimeout"].includes(callee.property.name));

const SLEEPS_COUNTED_PER_FILE = /(^|\/)apps\/realms\//;

const sleepsRefusedIn = (filename) => (SLEEPS_COUNTED_PER_FILE.test(filename) ? ["sleep"] : ["sleep", "pause"]);

const isARealSleep = (callee, sleeps) =>
  (callee.type === "Identifier" && sleeps.includes(callee.name)) ||
  (callee.type === "MemberExpression" &&
    isNamed(callee, ["sleep"]) &&
    callee.object.type === "Identifier" &&
    callee.object.name === "Bun");

const variableNamed = (scope, name) => {
  for (let at = scope; at; at = at.upper) {
    const found = at.set.get(name);
    if (found) return found;
  }
  return null;
};

const isADuration = (node, scope) => {
  if (!node) return false;
  if (node.type === "Literal") return typeof node.value === "number" || /^\d+$/.test(String(node.value));
  if (node.type === "CallExpression") return node.callee.type === "Identifier" && node.callee.name === "String";
  if (node.type === "BinaryExpression") return isADuration(node.left, scope) || isADuration(node.right, scope);
  if (node.type !== "Identifier") return false;
  const init = variableNamed(scope, node.name)?.defs[0]?.node?.init;
  return Boolean(init) && isADuration(init, scope);
};

const isTimedBrowserWait = (node, scope) =>
  node.arguments.some(
    (argument) =>
      argument.type === "ArrayExpression" &&
      argument.elements[0]?.type === "Literal" &&
      argument.elements[0].value === "wait" &&
      isADuration(argument.elements[1], scope),
  ) ||
  (node.arguments[0]?.type === "Literal" &&
    node.arguments[0].value === "wait" &&
    isADuration(node.arguments[1], scope));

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

const WATCH_WINDOW =
  "A window a step measures is counted per file: a new one is a wait that must earn its place, so raise the file's count in watch-windows-baseline.json only for a duration the step itself measures or plays.";

const watchWindows = (context) => ({
  CallExpression(node) {
    if (isNamed(node.callee, ["watchFor"])) context.report({ node, message: WATCH_WINDOW });
  },
});

const playtestWaits = (report, scopeOf) => ({
  CallExpression(node) {
    if (isFixedWait(node.callee) || isTimedBrowserWait(node, scopeOf(node)))
      report(
        node,
        "A fixed wait guesses how long the page takes, and a slower machine fails it: wait until what the step needs shows, with readUntil or waitFor (client-playtest/wait.mjs, proof-wait.mjs); a window whose length is what the step measures is watchFor.",
      );
  },
});

const testWaits = (report, sleeps) => {
  const message =
    "A promise a timer resolves guesses how long the code under test takes, and a loaded machine outruns the guess: wait for what the test needs, with vi.waitFor on it, its own event, or the fake clock; a mock that never answers is new Promise(() => {}).";
  const timers = [];
  let realClockInTheFile = false;
  return {
    NewExpression(node) {
      if (resolvesOnATimer(node)) timers.push(node);
    },
    CallExpression(node) {
      if (isARealSleep(node.callee, sleeps) && node.parent.type === "AwaitExpression") report(node, message);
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
    return isATest(context.filename)
      ? testWaits(report, sleepsRefusedIn(context.filename))
      : playtestWaits(report, (node) => context.sourceCode.getScope(node));
  },
};

const countWatchWindows = { create: (context) => watchWindows(context) };

const FIXED_WAIT_PLUGIN = { rules: { "no-fixed-wait": noFixedWait, "watch-window": countWatchWindows } };

export const fixedWaitGuardConfigs = [
  {
    files: SCRIPTS,
    ignores: ["apps/game/scripts/client-playtest/wait.mjs"],
    plugins: { "fixed-wait": FIXED_WAIT_PLUGIN },
    rules: { [WATCH_WINDOW_RULE]: "error" },
  },
  {
    files: [...SCRIPTS, EVERY_TEST],
    ignores: ["apps/game/scripts/client-playtest/wait.mjs", "apps/game/scripts/client-playtest/run-owner.mjs"],
    plugins: { "fixed-wait": FIXED_WAIT_PLUGIN },
    rules: { [FIXED_WAIT_RULE]: "error" },
  },
];

const PYTHON_WAIT =
  "A fixed wait guesses how long something takes: poll for what the script needs, and keep a gap a rate limit asks for in the file's one pace().";

const ownerOf = (lines, index) => {
  const indent = lines[index].search(/\S/);
  return lines
    .slice(0, index)
    .reverse()
    .find((line) => /^\s*def\s/.test(line) && line.search(/\S/) < indent);
};

const PYTHON_PACES = "python-paces-baseline.json";

export const findPythonFixedWaits = (repo, paces = readPaces(repo)) =>
  globSync("apps/game/scripts/**/*.py", { cwd: repo }).flatMap((file) => {
    const lines = readFileSync(resolve(repo, file), "utf8").split("\n");
    const sleeps = lines.flatMap((line, index) =>
      /\btime\.sleep\(/.test(line) && !/^\s*def pace\(/.test(ownerOf(lines, index) ?? "")
        ? [`${file}:${index + 1} ${PYTHON_WAIT}`]
        : [],
    );
    const calls = lines.filter((line) => /\bpace\(/.test(line) && !/^\s*def pace\(/.test(line)).length;
    const budget = paces[file] ?? 0;
    return calls > budget
      ? [...sleeps, `${file} ${PYTHON_WAIT} It paces ${calls} times, over its count of ${budget} in ${PYTHON_PACES}.`]
      : sleeps;
  });

const readPaces = (repo) => JSON.parse(readFileSync(resolve(repo, "apps/game/scripts", PYTHON_PACES), "utf8"));
