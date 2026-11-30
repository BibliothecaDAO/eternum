import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const FENCES = [
  {
    root: resolve(SRC, "three/debug"),
    specifier: /(?:^|\/)three\/debug(?:\/|$)/,
    message:
      "Production modules cannot import three/debug: keep debug renderers and fixtures inside debug or lab modules.",
  },
  {
    root: resolve(SRC, "testing"),
    specifier: /^@\/testing(?:\/|$)/,
    message: "Production modules cannot import testing: its fixtures serve tests and labs alone.",
  },
];

const literalValue = (node) => {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return undefined;
};

const crossesFence = (fence, specifier, filename) => {
  if (fence.specifier.test(specifier)) return true;
  if (!specifier.startsWith(".")) return false;
  const rel = relative(fence.root, resolve(dirname(filename), specifier));
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith("/"));
};

const noThreeDebug = {
  meta: { type: "problem", schema: [] },
  create: (context) => {
    const check = (node, source) => {
      const specifier = literalValue(source);
      const fence = specifier && FENCES.find((entry) => crossesFence(entry, specifier, context.filename));
      if (fence) context.report({ node, message: fence.message });
    };
    return {
      ImportDeclaration(node) {
        check(node, node.source);
      },
      ExportNamedDeclaration(node) {
        check(node, node.source);
      },
      ExportAllDeclaration(node) {
        check(node, node.source);
      },
      ImportExpression(node) {
        check(node, node.source);
      },
    };
  },
};

export const threeDebugGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/game/src/three/debug/**",
      "apps/game/src/ui/features/debug/**",
      "apps/game/src/lab/**",
      "apps/game/src/testing/**",
      "**/*.test.{ts,tsx}",
    ],
    plugins: { "three-debug": { rules: { "no-prod-import": noThreeDebug } } },
    rules: { "three-debug/no-prod-import": "error" },
  },
];
