const visit = (node, keys, see) => {
  if (!node || typeof node.type !== "string") return;
  see(node);
  for (const key of keys[node.type] ?? []) {
    const child = node[key];
    if (Array.isArray(child)) child.forEach((item) => visit(item, keys, see));
    else visit(child, keys, see);
  }
};

const TEST_CALLEES = new Set(["it", "test"]);
const SKIPPING = new Set(["skip", "todo", "skipIf", "runIf"]);
export const CALL_MATCHERS = new Set([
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

export const testCaseOf = (node) => {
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

export const insideSkippedDescribe = (node) => {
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

const holdsCheck = (node, keys) => {
  let found = false;
  visit(node, keys, (inner) => {
    if (inner.type === "CallExpression" && (expectationOf(inner) || isAssertHelper(inner))) found = true;
  });
  return found;
};

export const localCheckersOf = (ast, keys) => {
  const names = new Set();
  visit(ast, keys, (node) => {
    if (node.type === "FunctionDeclaration" && node.id && holdsCheck(node.body, keys)) names.add(node.id.name);
    if (
      node.type === "VariableDeclarator" &&
      node.id.type === "Identifier" &&
      node.init?.type?.endsWith("FunctionExpression") &&
      holdsCheck(node.init.body, keys)
    )
      names.add(node.id.name);
  });
  return names;
};

export const checksOf = (body, checkers, keys) => {
  const checks = [];
  let helpers = 0;
  let weakAsserts = 0;
  visit(body, keys, (node) => {
    if (node.type !== "CallExpression") return;
    const expectation = expectationOf(node);
    if (expectation) checks.push(expectation);
    else if (isAssertHelper(node) || (node.callee.type === "Identifier" && checkers.has(node.callee.name))) {
      helpers += 1;
      if (isWeakAssert(node)) weakAsserts += 1;
    }
  });
  return { checks, helpers, strongHelpers: helpers - weakAsserts, weakAsserts };
};

export const isWeakOnlyTest = (node, checkers, keys) => {
  const testCase = testCaseOf(node);
  if (!testCase?.body || testCase.skipped || insideSkippedDescribe(node)) return false;
  const { checks, strongHelpers, weakAsserts } = checksOf(testCase.body, checkers, keys);
  return (checks.length > 0 || weakAsserts > 0) && strongHelpers === 0 && checks.every(isWeak);
};
