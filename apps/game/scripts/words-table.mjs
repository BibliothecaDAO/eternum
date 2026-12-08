import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

const KIT_WORDS = resolve(dirname(fileURLToPath(import.meta.url)), "../src/ui/design-system/kit/words.ts");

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
    : node?.type === "TemplateLiteral"
      ? templateTextOf(node, constants)
      : node?.type === "Identifier"
        ? textOf(constants.get(node.name), constants)
        : node?.type === "MemberExpression" && !node.computed && node.object.type === "Identifier"
          ? textOf(propertyOf(constants.get(node.object.name), node.property.name), constants)
          : undefined;

const templateTextOf = (template, constants) => {
  const parts = template.expressions.map((expression) => textOf(bare(expression), constants));
  return parts.includes(undefined)
    ? undefined
    : template.quasis.map((quasi, index) => quasi.value.cooked + (parts[index] ?? "")).join("");
};

const named = (node, constants) => (node?.type === "Identifier" ? constants.get(node.name) : node);

const expressionAt = (path, source) => {
  const constants = constantsOf(source);
  const [name, ...keys] = path.split(".");
  const table = constants.get("en");
  const entry = table ? named(propertyOf(table, name), constants) : constants.get(name);
  return keys.reduce((node, key) => named(propertyOf(node, key), constants), entry);
};

export const wordAt = (path, source = readFileSync(KIT_WORDS, "utf8")) => {
  const text = textOf(expressionAt(path, source), constantsOf(source));
  if (text === undefined) throw new Error(`No written phrase at ${path} in the words table`);
  return text;
};

export const wordTemplateAt = (path, formattedValues, source = readFileSync(KIT_WORDS, "utf8")) => {
  const expression = expressionAt(path, source);
  const body = expression?.type === "ArrowFunctionExpression" ? expression.body : undefined;
  const branches = body?.type === "ConditionalExpression" ? [body.consequent, body.alternate] : [body];
  const template = branches.find(
    (branch) => branch?.type === "TemplateLiteral" && branch.expressions.length === formattedValues.length,
  );
  if (!template) throw new Error(`No written template at ${path} for ${formattedValues.length} values`);
  return template.quasis.map((part, index) => part.value.cooked + (formattedValues[index] ?? "")).join("");
};
