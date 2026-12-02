export const CLASS_SELECTOR_RULE = "class-selector/no-class-in-test";

const QUERIES = new Set(["querySelector", "querySelectorAll", "closest", "matches"]);
const BROWSER_COMMANDS = new Set(["click", "dblclick", "fill", "type", "hover", "focus", "check", "select", "wait"]);
const QUERY_IN_PAGE_CODE =
  /\b(?:querySelector(?:All)?|closest|matches)\(\s*(["'])((?:(?!\1).)*)\1|getElementsByClassName\(/g;

const TAGS =
  "a|article|aside|button|canvas|dialog|div|footer|form|h[1-6]|header|img|input|label|li|main|nav|ol|option|p|section|select|span|svg|table|td|tr|ul";
const BEFORE_A_CLASS = `(?:^|[\\s>+~,(:*\\])]|\\b(?:${TAGS}))`;
const HYPHENATED_CLASS = new RegExp(
  `(?:^|[\\s>+~,(:'"\`*]|\\b(?:${TAGS}))\\.-?[a-z][a-z0-9]*(?:[-_]+[a-z0-9]+)+(?![^{};'"\`]*\\{)`,
);
const ANY_CLASS = new RegExp(`${BEFORE_A_CLASS}\\.-?[a-z_][\\w-]*`);

const withoutAttributes = (text) => text.replace(/\[[^\]]*\]/g, "");

const namesAClass = (selector) => ANY_CLASS.test(withoutAttributes(selector));

const namesAHyphenatedClass = (text) => HYPHENATED_CLASS.test(withoutAttributes(text));

const queriesAClassInPageCode = (text) =>
  [...text.matchAll(QUERY_IN_PAGE_CODE)].some(([, , selector]) => selector === undefined || namesAClass(selector));

const textOf = (node) => {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateElement") return node.value.cooked ?? "";
  if (node?.type === "TemplateLiteral") return node.quasis.map((quasi) => quasi.value.cooked ?? "").join(" ");
  return null;
};

const initialValueOf = (scope, name) => {
  for (let at = scope; at; at = at.upper) {
    const variable = at.set.get(name);
    if (variable) return variable.defs[0]?.node.init ?? null;
  }
  return null;
};

const selectorText = (node, scope) =>
  node?.type === "Identifier" ? textOf(initialValueOf(scope, node.name)) : textOf(node);

const calledName = ({ callee }) => (callee.type === "MemberExpression" ? callee.property.name : callee.name);

const isBrowserCommand = (node) => BROWSER_COMMANDS.has(textOf(node.elements[0]));

const message =
  "Finding an element by its CSS class breaks when the look changes and the behaviour does not: find it by its role, its label or a data- attribute the code gives it.";

const noClassInTest = {
  create: (context) => {
    const report = (node) => context.report({ node, message });
    const namesAClassNotYetReported = (node) => {
      const text = selectorText(node, context.sourceCode.getScope(node));
      return text !== null && namesAClass(text) && !namesAHyphenatedClass(text);
    };
    return {
      "Literal, TemplateElement"(node) {
        const text = textOf(node);
        if (text !== null && (namesAHyphenatedClass(text) || queriesAClassInPageCode(text))) report(node);
      },
      CallExpression(node) {
        const name = calledName(node);
        if (name === "getElementsByClassName") report(node);
        else if (QUERIES.has(name) && namesAClassNotYetReported(node.arguments[0])) report(node);
      },
      ArrayExpression(node) {
        if (!isBrowserCommand(node)) return;
        for (const element of node.elements.slice(1)) {
          if (namesAClassNotYetReported(element)) report(element);
        }
      },
    };
  },
};

export const classSelectorGuardConfigs = [
  {
    files: [
      "apps/game/src/**/*.test.{ts,tsx}",
      "apps/game/scripts/client-playtest/**/*.mjs",
      "apps/game/scripts/run-*-playtest.mjs",
      "apps/game/scripts/run-panel-sweep.mjs",
    ],
    ignores: ["apps/game/scripts/**/*.test.mjs"],
    plugins: { "class-selector": { rules: { "no-class-in-test": noClassInTest } } },
    rules: { [CLASS_SELECTOR_RULE]: "error" },
  },
];
