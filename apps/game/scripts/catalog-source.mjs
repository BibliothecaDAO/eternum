import { readFileSync } from "node:fs";
import tseslint from "typescript-eslint";

const english = JSON.parse(
  readFileSync(new URL("../../../packages/types/src/words/locales/en.json", import.meta.url), "utf8"),
);

function phraseNode(call) {
  const [key, values] = call.arguments;
  const phrase = english[key.value];
  if (phrase === undefined) throw new Error(`Unknown phrase ${key.value}`);
  if (!values) return { type: "Literal", value: phrase };
  const expressions = [...phrase.matchAll(/\{(\w+)\}/g)].map(
    ([, name]) => values.properties.find((entry) => entry.key.name === name)?.value,
  );
  if (expressions.includes(undefined) || expressions.length !== values.properties.length)
    throw new Error(`Wrong arguments for ${key.value}`);
  const quasis = phrase.split(/\{\w+\}/g).map((cooked) => ({ type: "TemplateElement", value: { cooked } }));
  return { type: "TemplateLiteral", expressions, quasis };
}

function resolvePhrases(node) {
  if (!node || typeof node.type !== "string") return;
  for (const [key, value] of Object.entries(node)) {
    if (["parent", "tokens", "comments"].includes(key)) continue;
    for (const child of Array.isArray(value) ? value : [value]) resolvePhrases(child);
  }
  if (
    node.type === "CallExpression" &&
    ["message", "otherForms"].includes(node.callee.name) &&
    node.arguments[0]?.type === "Literal"
  )
    Object.assign(node, phraseNode(node));
  if (node.type === "SpreadElement" && node.argument.callee?.name === "otherForms")
    Object.assign(node, { type: "Property", key: { type: "Identifier", name: "other" }, value: node.argument });
}

export function catalogSource(source) {
  const { ast } = tseslint.parser.parseForESLint(source);
  resolvePhrases(ast);
  ast.body = ast.body.flatMap((node) =>
    node.type === "FunctionDeclaration" && node.id.name.startsWith("make") ? node.body.body : [node],
  );
  return ast;
}
