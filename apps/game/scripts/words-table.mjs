import { catalogSource } from "./catalog-source.mjs";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_WORDS = resolve(HERE, "../src/ui/design-system/kit/words.ts");
const SHARED_WORDS = ["table.ts", "faction.ts"].map((file) => resolve(HERE, "../../../packages/types/src/words", file));

const bare = (node) =>
  node?.type === "TSAsExpression" || node?.type === "TSSatisfiesExpression" ? bare(node.expression) : node;

const parsedSources = new Map();

const constantsOf = (source) => {
  if (!parsedSources.has(source)) parsedSources.set(source, parseConstants(source));
  return parsedSources.get(source);
};

const parseConstants = (source) =>
  new Map(
    catalogSource(source)
      .body.flatMap((node) =>
        node.type === "ExportNamedDeclaration"
          ? (node.declaration?.declarations ?? [])
          : node.type === "VariableDeclaration"
            ? node.declarations
            : [],
      )
      .filter((declaration) => declaration.id.name !== "FACTION" || declaration.init?.type !== "CallExpression")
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

const sharedConstants = () => constantsOf(SHARED_WORDS.map((path) => readFileSync(path, "utf8")).join("\n"));

const followed = (node, constants) => {
  if (node?.type === "Identifier") {
    if (constants.has(node.name)) return followed(constants.get(node.name), constants);
    return node.name === "sharedWords" ? followed(sharedConstants().get("en"), sharedConstants()) : { constants };
  }
  if (node?.type !== "MemberExpression" || node.computed) return { node, constants };
  const owner = followed(node.object, constants);
  return followed(propertyOf(owner.node, node.property.name), owner.constants);
};

const textOf = (written, writtenBeside) => {
  const { node, constants } = followed(written, writtenBeside);
  if (node?.type === "TemplateLiteral") return templateTextOf(node, constants);
  return node?.type === "Literal" && typeof node.value === "string" ? node.value : undefined;
};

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
