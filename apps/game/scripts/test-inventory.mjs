import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

const USAGE =
  "usage: node scripts/test-inventory.mjs [--log <test run log>]... [--json <out.json>] [--list <class>]\n" +
  "Counts every test of the repository per package and per file, sorts them into the classes of weak test with three examples each, " +
  "and, given the logs of vitest runs, ranks the slowest files and each package's wall time.";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const TEST_FILE = /\.(test|spec)\.(ts|tsx|mts|mjs|js)$/;
const SOURCE_FILE = /\.(ts|tsx|mts|mjs|js)$/;
const SKIP_KEYS = new Set(["parent", "loc", "range", "tokens", "comments"]);
const TEST_CALLEES = new Set(["it", "test"]);
const SKIPPING = new Set(["skip", "todo", "skipIf", "runIf"]);
const SNAPSHOT_MATCHERS = new Set(["toMatchSnapshot", "toMatchInlineSnapshot", "toMatchFileSnapshot"]);
const MARKUP_PROPERTIES = new Set(["innerHTML", "outerHTML"]);
const CALL_MATCHERS = new Set([
  "toHaveBeenCalled",
  "toHaveBeenCalledWith",
  "toHaveBeenCalledTimes",
  "toHaveBeenLastCalledWith",
  "toHaveBeenNthCalledWith",
  "toBeCalled",
  "toBeCalledWith",
]);
const PASSES_ON_NOTHING = new Set(["toBeFalsy", "toBeUndefined"]);
const BOOLEAN_METHODS = new Set([
  "includes",
  "has",
  "some",
  "every",
  "test",
  "startsWith",
  "endsWith",
  "contains",
  "hasAttribute",
  "matches",
  "isArray",
]);
const PASSES_ON_ANYTHING = new Set(["toBeTruthy", "toBeDefined", "toBeInstanceOf", "toBeTypeOf"]);
const SLEEP_CALLEES = /^(sleep|delay|wait|pause|waitMs|settle)$/;
const PARKED = /blitz|eternum-mode|EternumMode|GameMode\.Blitz|isBlitz/;
const CLASSES = [
  ["noAssertion", "asserts nothing: no expect, assert or check call in the test"],
  [
    "weakOnly",
    "asserts nothing meaningful: every check is truthy, defined, falsy, null, undefined or a bare call check",
  ],
  ["fakesOnly", "asserts only on fakes: every check is a toHaveBeenCalled* on a mock"],
  ["snapshot", "snapshot of markup: toMatchSnapshot or innerHTML/outerHTML compared"],
  ["testOnlyImport", "tests an export no production file imports: an internal helper, or dead code kept by its test"],
  ["nearDuplicate", "near-duplicate cases: same body as a sibling test but for literals, a table would merge them"],
  ["realTime", "timing-sensitive: a real sleep or a performance.now() measurement"],
  ["raisedTimeout", "slow: a test timeout raised to 10 s or more"],
  ["skipped", "skipped or todo: never runs"],
  ["parked", "parked Blitz/Eternum-mode code: kept until the owner says"],
  ["copiedSetup", "setup copied across files: the same helper written in two or more test files"],
];

const options = (args) => {
  if (args.includes("--help")) {
    console.log(USAGE);
    process.exit(0);
  }
  const valuesOf = (name) => args.flatMap((arg, at) => (arg === name && args[at + 1] ? [args[at + 1]] : []));
  return { logs: valuesOf("--log"), json: valuesOf("--json")[0], list: valuesOf("--list")[0] };
};

const packageOf = (file) => {
  const parts = file.split("/");
  return ["apps", "packages", "deploy", "contracts"].includes(parts[0]) && parts.length > 2
    ? `${parts[0]}/${parts[1]}`
    : parts[0];
};

const trackedFiles = () =>
  execFileSync("git", ["ls-files"], { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\n")
    .filter((file) => file && !file.includes("node_modules/") && !file.includes("/dist/"));

const parse = (file, code) =>
  tseslint.parser.parseForESLint(code, {
    jsx: file.endsWith(".tsx") || file.endsWith(".jsx"),
    loc: true,
    range: true,
    ecmaVersion: "latest",
    sourceType: "module",
  }).ast;

const walk = (node, visit, parent = undefined) => {
  if (!node || typeof node.type !== "string") return;
  node.parent = parent;
  visit(node);
  for (const key of Object.keys(node)) {
    if (SKIP_KEYS.has(key)) continue;
    const child = node[key];
    if (Array.isArray(child)) child.forEach((item) => walk(item, visit, node));
    else if (child && typeof child.type === "string") walk(child, visit, node);
  }
};

const shapeOf = (node, keepLiterals) => {
  if (Array.isArray(node)) return `[${node.map((item) => shapeOf(item, keepLiterals)).join(",")}]`;
  if (!node || typeof node.type !== "string") return String(node);
  if (!keepLiterals && node.type === "Literal") return "L";
  if (!keepLiterals && node.type === "TemplateElement") return "T";
  const parts = [node.type];
  if (node.type === "Identifier") parts.push(node.name);
  if (node.type === "Literal") parts.push(JSON.stringify(node.raw));
  if (node.type === "TemplateElement") parts.push(JSON.stringify(node.value.raw));
  for (const key of Object.keys(node)) {
    if (SKIP_KEYS.has(key) || key === "type" || key === "name" || key === "raw" || key === "value") continue;
    const child = node[key];
    if (child && typeof child === "object") parts.push(`${key}:${shapeOf(child, keepLiterals)}`);
    else if (child !== undefined && child !== null && key !== "start" && key !== "end") parts.push(`${key}=${child}`);
  }
  return `(${parts.join(" ")})`;
};

const calleeName = (callee) => {
  if (callee.type === "Identifier") return { base: callee.name, modifiers: [] };
  if (callee.type === "MemberExpression" && callee.property.type === "Identifier") {
    const inner = calleeName(callee.object);
    return inner && { base: inner.base, modifiers: [...inner.modifiers, callee.property.name] };
  }
  if (callee.type === "CallExpression") {
    const inner = calleeName(callee.callee);
    return inner && { base: inner.base, modifiers: inner.modifiers, table: callee.arguments[0] };
  }
  return undefined;
};

const testCaseOf = (node) => {
  if (node.type !== "CallExpression") return undefined;
  const name = calleeName(node.callee);
  if (!name || !TEST_CALLEES.has(name.base)) return undefined;
  if (
    name.modifiers.some(
      (modifier) =>
        !["only", "skip", "todo", "concurrent", "fails", "each", "skipIf", "runIf", "sequential"].includes(modifier),
    )
  )
    return undefined;
  const body = [...node.arguments].reverse().find((arg) => arg.type.endsWith("FunctionExpression"));
  if (!body && !name.modifiers.includes("todo")) return undefined;
  const title = node.arguments[0];
  const rows =
    name.modifiers.includes("each") && name.table?.type === "ArrayExpression"
      ? Math.max(1, name.table.elements.length)
      : 1;
  const timeout = node.arguments.find((arg, at) => at > 0 && arg.type === "Literal" && typeof arg.value === "number");
  return {
    node,
    body,
    rows,
    each: name.modifiers.includes("each"),
    skipped: name.modifiers.some((modifier) => SKIPPING.has(modifier)),
    title:
      title?.type === "Literal"
        ? String(title.value)
        : title?.type === "TemplateLiteral"
          ? title.quasis.map((q) => q.value.raw).join("…")
          : "(computed title)",
    timeout: timeout?.value,
  };
};

const insideSkippedDescribe = (node) => {
  for (let at = node.parent; at; at = at.parent) {
    if (at.type !== "CallExpression") continue;
    const name = calleeName(at.callee);
    if (name?.base === "describe" && name.modifiers.some((modifier) => SKIPPING.has(modifier))) return true;
  }
  return false;
};

const expectationOf = (call) => {
  if (call.callee.type !== "MemberExpression" || call.callee.property.type !== "Identifier") return undefined;
  let object = call.callee.object;
  let negated = false;
  while (object.type === "MemberExpression") {
    if (object.property.name === "not") negated = true;
    object = object.object;
  }
  if (object.type !== "CallExpression" || object.callee.type !== "Identifier" || object.callee.name !== "expect")
    return undefined;
  return { matcher: call.callee.property.name, negated, args: call.arguments, subject: object.arguments[0] };
};

const isBooleanExpression = (node) =>
  node?.type === "BinaryExpression" ||
  node?.type === "LogicalExpression" ||
  (node?.type === "UnaryExpression" && node.operator === "!") ||
  (node?.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    BOOLEAN_METHODS.has(node.callee.property.name));

const isWeak = ({ matcher, negated, args, subject }) =>
  (PASSES_ON_NOTHING.has(matcher) && !negated && !isBooleanExpression(subject)) ||
  (PASSES_ON_ANYTHING.has(matcher) && !negated && !(matcher === "toBeTruthy" && isBooleanExpression(subject))) ||
  (negated &&
    (matcher === "toBeNull" || matcher === "toBeUndefined" || matcher === "toBeTruthy" || matcher === "toThrow")) ||
  (CALL_MATCHERS.has(matcher) && args.length === 0) ||
  ((matcher === "toBeGreaterThan" || matcher === "toBeGreaterThanOrEqual") &&
    args[0]?.type === "Literal" &&
    args[0].value === 0);

const isAssertHelper = (call) => {
  const callee = call.callee;
  if (callee.type === "Identifier")
    return /^(assert|expect|check|verify|must|should)([A-Z_]|$)/.test(callee.name) && callee.name !== "expect";
  if (callee.type === "MemberExpression" && callee.object.type === "Identifier")
    return ["assert", "t"].includes(callee.object.name) && callee.property.type === "Identifier";
  return false;
};

const isWeakAssert = (call) =>
  ((call.callee.type === "Identifier" && call.callee.name === "assert") ||
    (call.callee.type === "MemberExpression" &&
      call.callee.object.name === "assert" &&
      call.callee.property.name === "ok")) &&
  !isBooleanExpression(call.arguments[0]);

const isSleep = (call) => {
  const callee = call.callee;
  if (callee.type === "Identifier" && SLEEP_CALLEES.test(callee.name))
    return (
      call.arguments[0]?.type === "Literal" &&
      typeof call.arguments[0].value === "number" &&
      call.arguments[0].value > 0
    );
  if (callee.type === "Identifier" && callee.name === "setTimeout") {
    const ms = call.arguments[1];
    const resolves = call.arguments[0]?.type === "Identifier";
    return resolves && ms?.type === "Literal" && ms.value > 0;
  }
  return false;
};

const isPerfMeasure = (call) =>
  call.callee.type === "MemberExpression" &&
  call.callee.object.type === "Identifier" &&
  call.callee.object.name === "performance" &&
  call.callee.property.name === "now";

const comparesMarkup = ({ subject, matcher, negated, args }) =>
  subject?.type === "MemberExpression" &&
  MARKUP_PROPERTIES.has(subject.property?.name) &&
  !negated &&
  ["toBe", "toEqual", "toMatch"].includes(matcher) &&
  !(args[0]?.type === "Literal" && args[0].value === "");

const judgeTest = (testCase, checkers) => {
  const checks = [];
  let helpers = 0;
  let weakAsserts = 0;
  let snapshot = false;
  let sleeps = 0;
  let perf = false;
  walk(
    testCase.body,
    (node) => {
      if (node.type !== "CallExpression") return;
      const expectation = expectationOf(node);
      if (expectation) {
        checks.push(expectation);
        if (SNAPSHOT_MATCHERS.has(expectation.matcher)) snapshot = true;
        if (comparesMarkup(expectation)) snapshot = true;
      } else if (isAssertHelper(node) || (node.callee.type === "Identifier" && checkers.has(node.callee.name))) {
        helpers += 1;
        if (isWeakAssert(node)) weakAsserts += 1;
      }
      if (isSleep(node)) sleeps += 1;
      if (isPerfMeasure(node)) perf = true;
    },
    testCase.node,
  );
  const strongHelpers = helpers - weakAsserts;
  return {
    noAssertion: checks.length === 0 && helpers === 0 && !testCase.skipped,
    weakOnly: (checks.length > 0 || weakAsserts > 0) && strongHelpers === 0 && checks.every(isWeak),
    fakesOnly:
      checks.length > 0 &&
      strongHelpers === 0 &&
      checks.every((check) => CALL_MATCHERS.has(check.matcher) && check.args.length > 0),
    snapshot,
    realTime: sleeps > 0 || perf,
    measures: perf,
    raisedTimeout: (testCase.timeout ?? 0) >= 10_000,
  };
};

const resolveImport = (from, specifier, files) => {
  let base;
  if (specifier.startsWith(".")) base = resolve(REPO, dirname(from), specifier);
  else if (specifier.startsWith("@/") && from.startsWith("apps/game/"))
    base = resolve(REPO, "apps/game/src", specifier.slice(2));
  else return undefined;
  const relativeBase = base.slice(REPO.length + 1).replace(/\.(js|mjs|ts|tsx)$/, "");
  return ["", ".ts", ".tsx", ".mjs", ".js", "/index.ts", "/index.tsx", "/index.mjs", "/index.js"]
    .map((suffix) => relativeBase + suffix)
    .find((candidate) => files.has(candidate));
};

const IMPORT = /import\s+(type\s+)?(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+([\w$]+))?\s*from\s*["']([^"']+)["']/g;
const REEXPORT = /export\s+(?:\*|\{([^}]*)\})\s*from\s*["']([^"']+)["']/g;

const importedNames = (code) => {
  const imports = [];
  for (const match of code.matchAll(IMPORT)) {
    if (match[1]) continue;
    const names = (match[3] ?? "")
      .split(",")
      .map(
        (part) =>
          part
            .trim()
            .replace(/^type\s+/, "")
            .split(/\s+as\s+/)[0],
      )
      .filter(Boolean);
    if (match[2]) names.push("default");
    if (match[4]) names.push("*");
    imports.push({ names, specifier: match[5] });
  }
  for (const match of code.matchAll(REEXPORT)) {
    const names = match[1]
      ? match[1]
          .split(",")
          .map((part) => part.trim().split(/\s+as\s+/)[0])
          .filter(Boolean)
      : ["*"];
    imports.push({ names, specifier: match[2] });
  }
  return imports;
};

const productionImports = (sources, files) => {
  const used = new Map();
  for (const file of sources) {
    let code;
    try {
      code = readFileSync(resolve(REPO, file), "utf8");
    } catch {
      continue;
    }
    for (const { names, specifier } of importedNames(code)) {
      const target = resolveImport(file, specifier, files);
      if (!target) continue;
      const set = used.get(target) ?? new Set();
      names.forEach((name) => set.add(name));
      used.set(target, set);
    }
  }
  return used;
};

const isTestSupport = (target) =>
  TEST_FILE.test(target) ||
  /(^|\/)(test-utils|test-support|testing|__tests__|__mocks__|fixtures?|mocks?|lab)\//.test(target) ||
  /[.-](fixtures?|helpers?|mocks?|testing|test-utils?)\.[^/]+$/.test(target);

const declaresTypeOrError = (code, name) =>
  new RegExp(
    `export\\s+(declare\\s+)?(type|interface)\\s+${name}\\b|export\\s+class\\s+${name}\\s+extends\\s+\\w*Error\\b`,
  ).test(code);

const testOnlyNames = (file, code, files, used) =>
  importedNames(code).flatMap(({ names, specifier }) => {
    const target = resolveImport(file, specifier, files);
    if (!target || isTestSupport(target)) return [];
    const production = used.get(target);
    if (production?.has("*")) return [];
    const declarations = readFileSync(resolve(REPO, target), "utf8");
    return names
      .filter(
        (name) =>
          name !== "*" && name !== "default" && !production?.has(name) && !declaresTypeOrError(declarations, name),
      )
      .map((name) => `${target}:${name}`);
  });

const topLevelHelpers = (ast, tests) => {
  const inTest = new Set(tests.map((testCase) => testCase.body));
  const helpers = [];
  walk(ast, (node) => {
    const fn =
      node.type === "FunctionDeclaration"
        ? node
        : node.type === "VariableDeclarator" && node.init?.type?.endsWith("FunctionExpression")
          ? node.init
          : undefined;
    if (!fn || fn.body?.type !== "BlockStatement" || fn.body.body.length < 3) return;
    for (let at = node.parent; at; at = at.parent) if (inTest.has(at)) return;
    helpers.push({ name: node.id?.name ?? "(anonymous)", line: node.loc.start.line, shape: shapeOf(fn, true) });
  });
  return helpers;
};

const examplesOf = (members) =>
  members
    .filter((line, at) => members.findIndex((other) => other.split(":")[0] === line.split(":")[0]) === at)
    .slice(0, 3);

const example = (file, line, text) => `${file}:${line}  ${text.slice(0, 110)}`;

const holdsCheck = (node) => {
  let found = false;
  walk(
    node,
    (inner) => {
      if (inner.type === "CallExpression" && (expectationOf(inner) || isAssertHelper(inner))) found = true;
    },
    node.parent,
  );
  return found;
};

const localCheckers = (ast) => {
  const names = new Set();
  walk(ast, (node) => {
    if (node.type === "FunctionDeclaration" && node.id && holdsCheck(node.body)) names.add(node.id.name);
    if (
      node.type === "VariableDeclarator" &&
      node.id.type === "Identifier" &&
      node.init?.type?.endsWith("FunctionExpression") &&
      holdsCheck(node.init.body)
    )
      names.add(node.id.name);
  });
  return names;
};

const usesAny = (body, names) => {
  if (names.size === 0) return false;
  let found = false;
  walk(
    body,
    (node) => {
      if (node.type === "Identifier" && names.has(node.name)) found = true;
    },
    body.parent,
  );
  return found;
};

const inventoryFile = (file, files, used, classes, copies) => {
  const code = readFileSync(resolve(REPO, file), "utf8");
  let ast;
  try {
    ast = parse(file, code);
  } catch (error) {
    return { file, tests: 0, parseError: error.message };
  }
  const tests = [];
  walk(ast, (node) => {
    const testCase = testCaseOf(node);
    if (testCase) tests.push({ ...testCase, skipped: testCase.skipped || insideSkippedDescribe(node) });
  });
  const count = tests.reduce((sum, testCase) => sum + testCase.rows, 0);
  const checkers = localCheckers(ast);
  const fakeClock = /useFakeTimers|onChainClock|advanceTimersBy|testClock|clock\.(advance|tick|waitFor)/.test(code);
  const add = (key, testCase, weight = testCase.rows) => {
    const entry = classes[key];
    entry.count += weight;
    entry.files.add(file);
    entry.members.push(example(file, testCase.node.loc.start.line, testCase.title));
  };
  const shapes = new Map();
  for (const testCase of tests) {
    if (!testCase.body) {
      add("skipped", testCase);
      continue;
    }
    const verdict = judgeTest(testCase, checkers);
    if (fakeClock) verdict.realTime = verdict.realTime && verdict.measures;
    if (testCase.skipped) add("skipped", testCase);
    for (const key of ["noAssertion", "weakOnly", "fakesOnly", "snapshot", "realTime", "raisedTimeout"])
      if (verdict[key]) add(key, testCase);
    if (!testCase.each && testCase.body.body?.type === "BlockStatement" && testCase.body.body.body.length >= 2) {
      const shape = shapeOf(testCase.body.body, false);
      shapes.set(shape, [...(shapes.get(shape) ?? []), testCase]);
    }
  }
  for (const group of shapes.values())
    if (group.length > 1) group.slice(1).forEach((testCase) => add("nearDuplicate", testCase));
  const testOnly = testOnlyNames(file, code, files, used);
  const internal = new Set(testOnly.map((name) => name.split(":").at(-1)));
  classes.testOnlyImport.names += testOnly.length;
  for (const testCase of tests.filter((candidate) => candidate.body && usesAny(candidate.body, internal)))
    add("testOnlyImport", testCase);
  if (PARKED.test(file) || PARKED.test(code)) {
    classes.parked.count += count;
    classes.parked.files.add(file);
    classes.parked.members.push(file);
  }
  for (const helper of topLevelHelpers(ast, tests))
    copies.set(helper.shape, [...(copies.get(helper.shape) ?? []), { file, ...helper }]);
  return { file, tests: count };
};

const copiedSetup = (copies, classes) => {
  const groups = [...copies.values()]
    .filter((group) => new Set(group.map((helper) => helper.file)).size > 1)
    .sort((a, b) => b.length - a.length);
  const entry = classes.copiedSetup;
  for (const group of groups) {
    entry.count += group.length;
    group.forEach((helper) => entry.files.add(helper.file));
    entry.members.push(
      `${group[0].name} x${group.length}: ${group.map((helper) => `${helper.file}:${helper.line}`).join(", ")}`,
    );
  }
  entry.groups = groups.length;
};

const stripAnsi = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");
const FILE_LINE = /^ [✓❯×↓] (\S+) \((\d+) tests?[^)]*\)(?: (\d+(?:\.\d+)?)(ms|s))?/;
const RUN_LINE = /^ RUN +v\S+ (\S+)/;
const DURATION_LINE = /^ +Duration +(\d+(?:\.\d+)?)(ms|s)/;
const TESTS_LINE = /^ +Tests +(.*)$/;

const readLog = (path) => {
  const files = [];
  const runs = [];
  let root = "";
  let config = "";
  for (const line of stripAnsi(readFileSync(path, "utf8")).split("\n")) {
    if (line.startsWith("> ")) config = line.match(/--config (\S+)/)?.[1] ?? "";
    const run = line.match(RUN_LINE);
    if (run) {
      const match = run[1].match(/((?:apps|packages|deploy|contracts)\/[^/]+)$/);
      root = match ? match[1] : ".";
      runs.push({ package: config ? `${root} (${config})` : root, seconds: 0, tests: "" });
      config = "";
      continue;
    }
    const file = line.match(FILE_LINE);
    if (file && file[3]) {
      files.push({
        file: root === "." ? file[1] : `${root}/${file[1]}`,
        tests: Number(file[2]),
        seconds: Number(file[3]) / (file[4] === "ms" ? 1000 : 1),
      });
      continue;
    }
    const duration = line.match(DURATION_LINE);
    if (duration && runs.length > 0) runs.at(-1).seconds = Number(duration[1]) / (duration[2] === "ms" ? 1000 : 1);
    const tests = line.match(TESTS_LINE);
    if (tests && runs.length > 0) runs.at(-1).tests = tests[1].trim();
  }
  return { files, runs };
};

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];
};

const timings = (logs) => {
  const byFile = new Map();
  const byPackage = new Map();
  for (const log of logs.map(readLog)) {
    log.files.forEach(({ file, seconds }) => byFile.set(file, [...(byFile.get(file) ?? []), seconds]));
    log.runs.forEach((run) => byPackage.set(run.package, [...(byPackage.get(run.package) ?? []), run]));
  }
  const slowest = [...byFile.entries()]
    .map(([file, seconds]) => ({
      file,
      median: median(seconds),
      min: Math.min(...seconds),
      max: Math.max(...seconds),
      runs: seconds.length,
    }))
    .sort((a, b) => b.median - a.median)
    .slice(0, 50);
  return { slowest, packages: [...byPackage.entries()].map(([name, runs]) => ({ name, runs })) };
};

const cairoTests = (files) => {
  const counts = new Map();
  for (const file of files.filter((name) => name.endsWith(".cairo"))) {
    const code = readFileSync(resolve(REPO, file), "utf8");
    const tests = (code.match(/#\[test\]/g) ?? []).length;
    if (tests > 0) counts.set(packageOf(file), (counts.get(packageOf(file)) ?? 0) + tests);
  }
  return counts;
};

const writeReport = ({ perFile, classes, timing, cairo }) => {
  const byPackage = new Map();
  for (const { file, tests } of perFile) {
    const entry = byPackage.get(packageOf(file)) ?? { files: 0, tests: 0 };
    entry.files += 1;
    entry.tests += tests;
    byPackage.set(packageOf(file), entry);
  }
  const total = perFile.reduce((sum, { tests }) => sum + tests, 0);
  const lines = [
    `TESTS: ${total} cases (each table row counted) in ${perFile.length} files`,
    "",
    "PER PACKAGE (files, cases)",
  ];
  [...byPackage.entries()]
    .sort((a, b) => b[1].tests - a[1].tests)
    .forEach(([name, { files, tests }]) =>
      lines.push(`  ${name.padEnd(34)} ${String(files).padStart(5)} ${String(tests).padStart(7)}`),
    );
  lines.push("", "CAIRO #[test] PER PACKAGE (read-only)");
  [...cairo.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([name, tests]) => lines.push(`  ${name.padEnd(34)} ${String(tests).padStart(7)}`));
  lines.push("", "CLASSES (cases, files; three examples)");
  for (const [key, label] of CLASSES) {
    const entry = classes[key];
    const extra =
      key === "copiedSetup" ? ` in ${entry.groups} helpers` : key === "testOnlyImport" ? `, ${entry.names} names` : "";
    lines.push(`  ${key}: ${entry.count} cases, ${entry.files.size} files${extra}  (${label})`);
    examplesOf(entry.members).forEach((line) => lines.push(`      ${line}`));
  }
  lines.push("", "LARGEST FILES (cases)");
  [...perFile]
    .sort((a, b) => b.tests - a.tests)
    .slice(0, 20)
    .forEach(({ file, tests }) => lines.push(`  ${String(tests).padStart(5)}  ${file}`));
  if (timing.packages.length > 0) {
    lines.push("", "PACKAGE WALL TIME PER VITEST RUN (s, each run)");
    timing.packages.forEach(({ name, runs }) =>
      lines.push(`  ${name.padEnd(34)} ${runs.map((run) => run.seconds.toFixed(1)).join(" ")}  [${runs.at(-1).tests}]`),
    );
    lines.push("", "SLOWEST 50 FILES (median s [min-max] over runs)");
    timing.slowest.forEach(({ file, median: m, min, max, runs }) =>
      lines.push(`  ${m.toFixed(1).padStart(6)} [${min.toFixed(1)}-${max.toFixed(1)}] x${runs}  ${file}`),
    );
  }
  const parseErrors = perFile.filter((entry) => entry.parseError);
  if (parseErrors.length > 0)
    lines.push(
      "",
      `UNPARSED (${parseErrors.length})`,
      ...parseErrors.map((entry) => `  ${entry.file}: ${entry.parseError}`),
    );
  return lines.join("\n");
};

const run = () => {
  const { logs, json, list } = options(process.argv.slice(2));
  const tracked = trackedFiles();
  const files = new Set(tracked);
  const testFiles = tracked.filter((file) => TEST_FILE.test(file));
  const sources = tracked.filter((file) => SOURCE_FILE.test(file) && !TEST_FILE.test(file) && !file.endsWith(".d.ts"));
  const used = productionImports(sources, files);
  const classes = Object.fromEntries(
    CLASSES.map(([key]) => [key, { count: 0, files: new Set(), members: [], names: 0 }]),
  );
  const copies = new Map();
  const perFile = testFiles.map((file) => inventoryFile(file, files, used, classes, copies));
  copiedSetup(copies, classes);
  const report = { perFile, classes, timing: timings(logs), cairo: cairoTests(tracked) };
  console.log(list ? classes[list].members.join("\n") : writeReport(report));
  if (json)
    writeFileSync(
      json,
      JSON.stringify(
        {
          ...report,
          classes: Object.fromEntries(
            Object.entries(classes).map(([key, entry]) => [key, { ...entry, files: [...entry.files] }]),
          ),
          cairo: Object.fromEntries(report.cairo),
        },
        null,
        2,
      ),
    );
};

run();
