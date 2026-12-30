import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");

const literalValue = (node) => {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return undefined;
};

const crossesFence = (fence, specifier, filename) => {
  if (fence.specifier.test(specifier)) return true;
  if (!fence.root || !specifier.startsWith(".")) return false;
  const rel = relative(fence.root, resolve(dirname(filename), specifier));
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith("/"));
};

export const importFenceRule = (fences) => ({
  meta: { type: "problem", schema: [] },
  create: (context) => {
    const check = (node) => {
      const specifier = literalValue(node.source);
      const fence = specifier && fences.find((entry) => crossesFence(entry, specifier, context.filename));
      if (fence) context.report({ node, message: fence.message });
    };
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
});
