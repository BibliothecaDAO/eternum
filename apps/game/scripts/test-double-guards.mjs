import { globSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

export const TEST_DOUBLE_RULE = "test-double/no-module-fake";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const workspaceGlobs = () =>
  readFileSync(resolve(REPO, "pnpm-workspace.yaml"), "utf8")
    .split("\n\n")[0]
    .split("\n")
    .flatMap((line) => line.match(/^\s+-\s+"?([^"]+)"?$/)?.slice(1) ?? []);

const WORKSPACE_PACKAGES = workspaceGlobs()
  .flatMap((glob) => globSync(`${glob}/package.json`, { cwd: REPO }))
  .map((file) => JSON.parse(readFileSync(resolve(REPO, file), "utf8")).name)
  .filter(Boolean);

const isWorkspacePackage = (specifier) =>
  WORKSPACE_PACKAGES.some((name) => specifier === name || specifier.startsWith(`${name}/`));

const isInRepo = (specifier) =>
  specifier.startsWith(".") || specifier.startsWith("@/") || isWorkspacePackage(specifier);

const isBoundaryModule = (specifier) => !isInRepo(specifier);

const MOCKERS = new Set(["mock", "doMock"]);

const isModuleMock = ({ callee }) =>
  callee.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  callee.object.name === "vi" &&
  MOCKERS.has(callee.property.name);

const specifierOf = (node) => {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  if (node?.type === "ImportExpression") return specifierOf(node.source);
  return null;
};

const isFunction = (node) => node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

const childrenOf = (node) =>
  Object.entries(node)
    .filter(([key]) => key !== "parent")
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter((value) => value && typeof value.type === "string");

const someNode = (node, test) => test(node) || childrenOf(node).some((child) => someNode(child, test));

const callsOriginal = (factory) => {
  const original = factory.params[0]?.type === "Identifier" ? factory.params[0].name : null;
  return someNode(
    factory.body,
    (node) =>
      node.type === "CallExpression" &&
      ((original !== null && node.callee.type === "Identifier" && node.callee.name === original) ||
        (node.callee.type === "MemberExpression" &&
          node.callee.object.name === "vi" &&
          node.callee.property.name === "importActual")),
  );
};

const spreads = (factory) => someNode(factory.body, (node) => node.type === "SpreadElement");

const keepsTheOriginal = (factory) => callsOriginal(factory) && spreads(factory);

const message = (specifier, how) =>
  `${how} "${specifier}", a module of this repo: the test checks the fake, not the code. Run the real module, or spread importOriginal() and override the one boundary call (network, browser, WebGL, timers, a third-party SDK).`;

const noModuleFake = {
  create: (context) => ({
    CallExpression(node) {
      if (!isModuleMock(node)) return;
      const specifier = specifierOf(node.arguments[0]);
      if (specifier === null || isBoundaryModule(specifier)) return;
      const factory = node.arguments[1];
      if (factory === undefined) context.report({ node, message: message(specifier, "An automock replaces") });
      else if (isFunction(factory) && !keepsTheOriginal(factory))
        context.report({ node, message: message(specifier, "A factory replaces") });
    },
  }),
};

export const TEST_DOUBLE_FILES = [
  "apps/*/src/**/*.{ts,tsx,mjs,js}",
  "apps/*/server/**/*.{ts,tsx,mjs,js}",
  "apps/game/scripts/**/*.{mjs,js}",
  "packages/*/src/**/*.{ts,tsx,mjs,js}",
];

export const testDoubleGuardConfigs = [
  {
    files: TEST_DOUBLE_FILES,
    languageOptions: { parser: tseslint.parser },
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
    plugins: { "test-double": { rules: { "no-module-fake": noModuleFake } } },
    rules: { [TEST_DOUBLE_RULE]: "error" },
  },
];
