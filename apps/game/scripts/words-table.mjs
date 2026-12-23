import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

const KIT_WORDS = resolve(dirname(fileURLToPath(import.meta.url)), "../src/ui/design-system/kit/words.ts");

const bare = (node) =>
  node?.type === "TSAsExpression" || node?.type === "TSSatisfiesExpression" ? bare(node.expression) : node;

const parsedSources = new Map();

const constantsOf = (source) => {
  if (!parsedSources.has(source)) parsedSources.set(source, parseConstants(source));
  return parsedSources.get(source);
};

const parseConstants = (source) =>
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
        object.properties.find(
          (entry) => entry.type === "Property" && !entry.computed && (entry.key.name ?? entry.key.value) === key,
        )?.value,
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

const tableEntry = (constants, name) => named(propertyOf(constants.get("en"), name), constants);
const moduleConstant = (constants, name) => constants.get(name);

const readingOf = (source) =>
  source === undefined
    ? { source: readFileSync(KIT_WORDS, "utf8"), rootOf: tableEntry, place: "the words table" }
    : { source, rootOf: moduleConstant, place: "that module" };

const expressionAt = (path, { source, rootOf }) => {
  const constants = constantsOf(source);
  const [name, ...keys] = path.split(".");
  return keys.reduce((node, key) => named(propertyOf(node, key), constants), rootOf(constants, name));
};

export const wordAt = (path, source) => {
  const reading = readingOf(source);
  const text = textOf(expressionAt(path, reading), constantsOf(reading.source));
  if (text === undefined) throw new Error(`No written phrase at ${path} in ${reading.place}`);
  return text;
};

export const wordTemplateAt = (path, formattedValues, source) => {
  const expression = expressionAt(path, readingOf(source));
  const body = expression?.type === "ArrowFunctionExpression" ? expression.body : expression;
  const branches = body?.type === "ConditionalExpression" ? [body.consequent, body.alternate] : [body];
  const template = branches.find(
    (branch) => branch?.type === "TemplateLiteral" && branch.expressions.length === formattedValues.length,
  );
  if (!template) throw new Error(`No written template at ${path} for ${formattedValues.length} values`);
  return template.quasis.map((part, index) => part.value.cooked + (formattedValues[index] ?? "")).join("");
};

export const wordGroupAt = (path) => {
  const group = expressionAt(path, readingOf());
  return group?.type === "ObjectExpression" ? group.properties.map((entry) => entry.key?.name) : null;
};

export const wordFormsAt = (path, source) => {
  const reading = readingOf(source);
  const forms = expressionAt(path, reading);
  if (forms?.type !== "ObjectExpression") return null;
  const constants = constantsOf(reading.source);
  return forms.properties.map((entry) => textOf(bare(entry.value), constants)).filter((text) => text !== undefined);
};
