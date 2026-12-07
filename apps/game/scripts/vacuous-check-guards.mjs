import tseslint from "typescript-eslint";

export const VACUOUS_CHECK_RULE = "vacuous/no-check-over-nothing";
export const UNNAMED_THROW_RULE = "vacuous/no-unnamed-throw";

const TESTS = ["apps/game/src/**/*.test.{ts,tsx}", "apps/game/build/**/*.test.ts", "apps/game/scripts/**/*.test.mjs"];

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

const vacuous = { rules: { "no-check-over-nothing": noCheckOverNothing, "no-unnamed-throw": noUnnamedThrow } };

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
];
