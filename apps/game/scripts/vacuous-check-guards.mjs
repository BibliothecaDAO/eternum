import { basename, matchesGlob } from "node:path";

import tseslint from "typescript-eslint";

import { isWeakOnlyTest, localCheckersOf } from "./test-checks.mjs";

export const VACUOUS_CHECK_RULE = "vacuous/no-check-over-nothing";
export const UNNAMED_THROW_RULE = "vacuous/no-unnamed-throw";
export const TWIN_TEST_RULE = "vacuous/no-twin-tests";
export const MARKUP_SNAPSHOT_RULE = "vacuous/no-markup-snapshot";
export const WEAK_ONLY_RULE = "vacuous/no-weak-only-test";

const TESTS = ["apps/game/src/**/*.test.{ts,tsx}", "apps/game/build/**/*.test.ts", "apps/game/scripts/**/*.test.mjs"];

const TEST_NAME = "*.{test,spec}.{ts,tsx,mts,mjs,js}";

export const EVERY_TEST = `**/${TEST_NAME}`;

export const isTestFile = (file) => matchesGlob(basename(file), TEST_NAME);

const EVERY_PACKAGE_TESTS = [
  "apps/*/src/**/*.test.{ts,tsx,mjs,js}",
  "apps/*/server/**/*.test.{ts,tsx,mjs,js}",
  "apps/game/scripts/**/*.test.mjs",
  "packages/*/src/**/*.test.{ts,tsx,mjs,js}",
];

const MESSAGE =
  "A check over a list passes when the list is empty: run it over nonEmpty(items) (src/testing/non-empty.ts) or a literal list.";

const OVER_NOTHING = {
  every: true,
  some: false,
  filter: [],
  find: undefined,
  findLast: undefined,
  findIndex: -1,
  findLastIndex: -1,
};

const UNKNOWN = Symbol("unknown");

const MATCHERS = {
  toBe: (value, expected) => value === expected,
  toEqual: (value, expected) => JSON.stringify(value) === JSON.stringify(expected),
  toStrictEqual: (value, expected) => JSON.stringify(value) === JSON.stringify(expected),
  toHaveLength: (value, expected) => value?.length === expected,
  toBeTruthy: (value) => Boolean(value),
  toBeFalsy: (value) => !value,
  toBeUndefined: (value) => value === undefined,
  toBeDefined: (value) => value !== undefined,
};

const TYPE_WRAPPERS = new Set(["TSAsExpression", "TSSatisfiesExpression"]);

const isCheckedList = (node) =>
  (TYPE_WRAPPERS.has(node.type) && isCheckedList(node.expression)) ||
  (node.type === "ArrayExpression" && node.elements.some((element) => element && element.type !== "SpreadElement")) ||
  (node.type === "CallExpression" && node.callee.name === "nonEmpty");

const runsBetweenNumbers = ({ init, test }) =>
  init?.type === "VariableDeclaration" &&
  init.declarations.every((declaration) => declaration.init?.type === "Literal") &&
  test?.type === "BinaryExpression" &&
  test.right.type === "Literal";

const constantOf = (node) => {
  if (!node) return undefined;
  if (node.type === "Literal") return node.value;
  if (node.type === "Identifier" && node.name === "undefined") return undefined;
  if (node.type === "ArrayExpression" && node.elements.length === 0) return [];
  if (node.type === "UnaryExpression" && node.operator === "-" && node.argument.type === "Literal")
    return -node.argument.value;
  return UNKNOWN;
};

const searchOf = (node) => {
  const length = node.type === "MemberExpression" && node.property.name === "length";
  const call = length ? node.object : node;
  if (call.type !== "CallExpression" || call.callee.type !== "MemberExpression") return undefined;
  const method = call.callee.property.name;
  if (!Object.hasOwn(OVER_NOTHING, method) || isCheckedList(call.callee.object)) return undefined;
  return { call, overNothing: length ? OVER_NOTHING[method]?.length : OVER_NOTHING[method] };
};

const assertionOf = (expectCall) => {
  let member = expectCall.parent;
  const negated = member?.type === "MemberExpression" && member.property.name === "not";
  if (negated) member = member.parent;
  const call = member?.parent;
  if (member?.type !== "MemberExpression" || call?.type !== "CallExpression" || call.callee !== member)
    return undefined;
  const matcher = MATCHERS[member.property.name];
  return matcher && { matcher, expected: constantOf(call.arguments[0]), negated };
};

const passesOverNothing = (expectCall) => {
  const search = searchOf(expectCall.arguments[0] ?? {});
  const assertion = assertionOf(expectCall);
  if (!search || !assertion || assertion.expected === UNKNOWN) return undefined;
  const passes = assertion.matcher(search.overNothing, assertion.expected);
  return (assertion.negated ? !passes : passes) ? search.call : undefined;
};

const holdsAnExpect = (node, keys) => {
  if (!node || typeof node.type !== "string") return false;
  if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "expect") return true;
  return (keys[node.type] ?? []).some((key) => [node[key]].flat().some((child) => child && holdsAnExpect(child, keys)));
};

const isIterationCall = (node, name) =>
  node.callee.type === "MemberExpression" &&
  node.callee.property.type === "Identifier" &&
  node.callee.property.name === name;

const noCheckOverNothing = {
  create: (context) => {
    const keys = context.sourceCode.visitorKeys;
    const report = (node) => context.report({ node, message: MESSAGE });
    return {
      ForOfStatement(node) {
        if (!isCheckedList(node.right) && holdsAnExpect(node.body, keys)) report(node);
      },
      ForStatement(node) {
        if (!runsBetweenNumbers(node) && holdsAnExpect(node.body, keys)) report(node);
      },
      CallExpression(node) {
        if (
          (isIterationCall(node, "forEach") || isIterationCall(node, "map")) &&
          !isCheckedList(node.callee.object) &&
          holdsAnExpect(node.arguments[0], keys)
        )
          report(node);
        const search = node.callee.type === "Identifier" && node.callee.name === "expect" && passesOverNothing(node);
        if (search) report(search);
      },
    };
  },
};

const UNNAMED_THROW_MESSAGE =
  "A bare toThrow() passes on any error, the TypeError of a broken subject included: name the error the code throws, by its message, a RegExp or its class.";

const THROW_MATCHERS = new Set(["toThrow", "toThrowError"]);

const isNegated = (member) => member.object.type === "MemberExpression" && member.object.property.name === "not";

const isUnnamedThrow = ({ callee, arguments: args }) =>
  callee.type === "MemberExpression" &&
  callee.property.type === "Identifier" &&
  THROW_MATCHERS.has(callee.property.name) &&
  args.length === 0 &&
  !isNegated(callee);

const noUnnamedThrow = {
  create: (context) => ({
    CallExpression(node) {
      if (isUnnamedThrow(node)) context.report({ node, message: UNNAMED_THROW_MESSAGE });
    },
  }),
};

const TWIN_MESSAGE =
  "This test repeats an earlier test beside it with other values: fold their cases into one test over a table of them.";

const SHAPE_FIELDS = ["name", "operator", "computed", "kind", "prefix", "async"];

const shapeOf = (node, keys) => {
  if (Array.isArray(node)) return `[${node.map((child) => shapeOf(child, keys)).join(",")}]`;
  if (!node || typeof node.type !== "string") return String(node);
  if (node.type === "Literal") return "L";
  if (node.type === "TemplateElement") return "T";
  const fields = SHAPE_FIELDS.filter((field) => node[field] !== undefined).map((field) => `${field}=${node[field]}`);
  const children = (keys[node.type] ?? []).map((key) => shapeOf(node[key], keys));
  return `(${node.type} ${fields.join(" ")} ${children.join(" ")})`;
};

const testBodyOf = (node) => {
  if (node.callee.type !== "Identifier" || !["it", "test"].includes(node.callee.name)) return undefined;
  const body = node.arguments.at(-1);
  if (!body?.type?.endsWith("FunctionExpression") || body.body.type !== "BlockStatement") return undefined;
  return body.body.body.length >= 2 ? body.body : undefined;
};

export const isTwinTest = (node, keys, shapesIn) => {
  const body = testBodyOf(node);
  if (!body) return false;
  const block = node.parent.parent;
  const seen = shapesIn.get(block) ?? new Set();
  const shape = shapeOf(body, keys);
  const twin = seen.has(shape);
  shapesIn.set(block, seen.add(shape));
  return twin;
};

const noTwinTests = {
  create: (context) => {
    const keys = context.sourceCode.visitorKeys;
    const shapesIn = new Map();
    return {
      CallExpression(node) {
        if (isTwinTest(node, keys, shapesIn)) context.report({ node, message: TWIN_MESSAGE });
      },
    };
  },
};

const MARKUP_MESSAGE =
  "A snapshot of markup fails on every harmless change and passes a wrong one: check what the player reads or can do (text, role, state).";

const SNAPSHOT_MATCHERS = new Set(["toMatchSnapshot", "toMatchInlineSnapshot", "toMatchFileSnapshot"]);
const MARKUP_PROPERTIES = new Set(["innerHTML", "outerHTML"]);

const EQUALITY_MATCHERS = new Set(["toBe", "toEqual", "toStrictEqual"]);

const comparesMarkup = (node) => {
  const subject = node.arguments[0];
  const member = node.parent;
  const call = member?.parent;
  return (
    subject?.type === "MemberExpression" &&
    MARKUP_PROPERTIES.has(subject.property.name) &&
    member.type === "MemberExpression" &&
    EQUALITY_MATCHERS.has(member.property.name) &&
    call?.type === "CallExpression" &&
    constantOf(call.arguments[0]) !== ""
  );
};

export const isMarkupSnapshot = (node) =>
  (node.callee.type === "MemberExpression" &&
    node.callee.property.type === "Identifier" &&
    SNAPSHOT_MATCHERS.has(node.callee.property.name)) ||
  (node.callee.type === "Identifier" && node.callee.name === "expect" && comparesMarkup(node));

const noMarkupSnapshot = {
  create: (context) => ({
    CallExpression(node) {
      if (isMarkupSnapshot(node)) context.report({ node, message: MARKUP_MESSAGE });
    },
  }),
};

const WEAK_ONLY_MESSAGE =
  "This test passes whatever the code returns, nothing included: each check is truthy, defined, falsy, undefined or a bare call. Check the exact value.";

const noWeakOnlyTest = {
  create: (context) => {
    const keys = context.sourceCode.visitorKeys;
    let checkers = new Set();
    return {
      Program(node) {
        checkers = localCheckersOf(node, keys);
      },
      CallExpression(node) {
        if (isWeakOnlyTest(node, checkers, keys)) context.report({ node, message: WEAK_ONLY_MESSAGE });
      },
    };
  },
};

const vacuous = {
  rules: {
    "no-check-over-nothing": noCheckOverNothing,
    "no-unnamed-throw": noUnnamedThrow,
    "no-twin-tests": noTwinTests,
    "no-markup-snapshot": noMarkupSnapshot,
    "no-weak-only-test": noWeakOnlyTest,
  },
};

export const vacuousCheckGuardConfigs = [
  {
    files: TESTS,
    plugins: { vacuous },
    rules: { [VACUOUS_CHECK_RULE]: "error" },
  },
  {
    files: EVERY_PACKAGE_TESTS,
    languageOptions: { parser: tseslint.parser },
    plugins: { vacuous },
    rules: { [UNNAMED_THROW_RULE]: "error" },
  },
  {
    files: [EVERY_TEST],
    languageOptions: { parser: tseslint.parser },
    plugins: { vacuous },
    rules: { [TWIN_TEST_RULE]: "error", [MARKUP_SNAPSHOT_RULE]: "error", [WEAK_ONLY_RULE]: "error" },
  },
];
