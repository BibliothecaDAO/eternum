import { readFileSync } from "node:fs";
import tseslint from "typescript-eslint";

const KIT_WORDS = new URL("../src/ui/design-system/kit/words.ts", import.meta.url);

const bare = (node) =>
  node?.type === "TSAsExpression" || node?.type === "TSSatisfiesExpression" ? bare(node.expression) : node;

const constantsOf = (source) =>
  new Map(
    tseslint.parser
      .parseForESLint(source)
      .ast.body.flatMap((node) =>
        node.type === "ExportNamedDeclaration"
          ? (node.declaration?.declarations ?? [])
          : node.type === "VariableDeclaration"
            ? node.declarations
            : [],
      )
      .map((declaration) => [declaration.id.name, bare(declaration.init)]),
  );

const propertyOf = (object, key) =>
  object?.type === "ObjectExpression"
    ? bare(
        object.properties.find((entry) => entry.type === "Property" && !entry.computed && entry.key.name === key)
          ?.value,
      )
    : undefined;

const textOf = (node, constants) =>
  node?.type === "Literal" && typeof node.value === "string"
    ? node.value
    : node?.type === "TemplateLiteral" && node.expressions.length === 0
      ? node.quasis[0].value.cooked
      : node?.type === "Identifier"
        ? textOf(constants.get(node.name), constants)
        : undefined;

const expressionAt = (path, source) => {
  const [name, ...keys] = path.split(".");
  return keys.reduce(propertyOf, constantsOf(source).get(name));
};

export const wordAt = (path, source = readFileSync(KIT_WORDS, "utf8")) => {
  const text = textOf(expressionAt(path, source), constantsOf(source));
  if (text === undefined) throw new Error(`No written phrase at ${path} in the words table`);
  return text;
};

export const wordTemplateAt = (path, formattedValues, source = readFileSync(KIT_WORDS, "utf8")) => {
  const expression = expressionAt(path, source);
  const template = expression?.type === "ArrowFunctionExpression" && expression.body;
  if (template?.type !== "TemplateLiteral" || template.expressions.length !== formattedValues.length)
    throw new Error(`No written template at ${path} for ${formattedValues.length} values`);
  return template.quasis.map((part, index) => part.value.cooked + (formattedValues[index] ?? "")).join("");
};
