import { nativeFactModels } from "../../../contracts/l3/world-native/schema/client.gen.ts";
import { readFileSync } from "node:fs";

export const SHORT_WORD_COPY_RULE = "words/no-short-copied-phrase";

const SHORT_COPY_LENGTH = 8;
const LONG_COPY_LENGTH = 12;

const english = JSON.parse(
  readFileSync(new URL("../../../packages/types/src/words/locales/en.json", import.meta.url), "utf8"),
);
const isPropertyKey = (node, parent) => parent?.type === "Property" && parent.key === node && !parent.computed;
const isModuleSource = (parent) =>
  parent?.type === "ImportDeclaration" ||
  parent?.type === "ExportNamedDeclaration" ||
  parent?.type === "ExportAllDeclaration";
const isTypeOnly = (parent) => parent?.type === "TSLiteralType";
const isDeveloperMessage = (parent) => parent?.type === "NewExpression" && parent.callee.name === "Error";

const isPhraseSite = (node, parent) =>
  !isPropertyKey(node, parent) && !isModuleSource(parent) && !isTypeOnly(parent) && !isDeveloperMessage(parent);

const staticLength = (parts) => parts.reduce((sum, part) => sum + part.trim().length, 0);

const asPattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const templatePattern = (parts) => new RegExp(`^${parts.map(asPattern).join(".+?")}$`, "s");

export const readPlayerPhrases = (sources = Object.values(english), minLength = SHORT_COPY_LENGTH) => {
  const whole = new Set();
  const templates = [];
  for (const phrase of sources) {
    const parts = phrase.split(/\{\w+\}/g);
    const length = staticLength(parts);
    if (length < minLength) continue;
    if (parts.length === 1) whole.add(phrase);
    else templates.push({ pattern: templatePattern(parts), length });
  }
  if (whole.size === 0) throw new Error("No player phrases read from the words modules");
  return { whole, templates, minLength };
};

export const copiesAPhrase = ({ whole, templates, minLength }, text) =>
  text.trim().length >= minLength &&
  (whole.has(text) || templates.some(({ pattern, length }) => length * 2 >= text.trim().length && pattern.test(text)));

const PHRASES = readPlayerPhrases();
const LONG_PHRASES = readPlayerPhrases(undefined, LONG_COPY_LENGTH);

const TEST_CALLS = new Set(["describe", "it", "test"]);
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const calleeRoot = (callee) => (callee?.type === "MemberExpression" ? calleeRoot(callee.object) : callee);
const isExpectation = (node) => node.type === "CallExpression" && calleeRoot(node.callee)?.name === "expect";
const isTitle = (node, parent) =>
  parent?.type === "CallExpression" &&
  parent.arguments[0] === node &&
  TEST_CALLS.has(calleeRoot(parent.callee.type === "CallExpression" ? parent.callee.callee : parent.callee)?.name);
const isInputValue = (ancestor, child) => ancestor.type === "Property" && ancestor.value === child;

const COPY = "copy";
const STAND_IN = "standIn";
const EM_DASH_MESSAGE = "emDash";
const EM_DASH = "\u2014";
const UNKNOWN_CONSTANT_SUFFIX = "packages/types/src/words/table.ts";

const isUnknownConstant = (node, parent, filename) =>
  filename.replace(/\\/g, "/").endsWith(UNKNOWN_CONSTANT_SUFFIX) &&
  parent?.type === "VariableDeclarator" &&
  parent.id?.type === "Identifier" &&
  parent.id.name === "UNKNOWN" &&
  node.type === "Literal" &&
  node.value === EM_DASH;

const noEmDash = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      [EM_DASH_MESSAGE]:
        "No em-dash (\u2014) in player-facing code: use a colon, middle dot, or period for prose, and read sharedWords.unknown from @bibliothecadao/types for unknown values.",
    },
  },
  create: (context) => {
    const filename = context.filename ?? "";
    const parentOf = (node) => context.sourceCode.getAncestors(node).at(-1);
    const report = (node) => context.report({ node, messageId: EM_DASH_MESSAGE });
    return {
      Literal(node) {
        if (typeof node.value !== "string" || !node.value.includes(EM_DASH)) return;
        const parent = parentOf(node);
        if (!isPhraseSite(node, parent) || isUnknownConstant(node, parent, filename)) return;
        report(node);
      },
      TemplateLiteral(node) {
        if (!isPhraseSite(node, parentOf(node))) return;
        for (const quasi of node.quasis) {
          if ((quasi.value.cooked ?? "").includes(EM_DASH)) report(quasi);
        }
      },
      JSXText(node) {
        if (node.value.includes(EM_DASH)) report(node);
      },
    };
  },
};

function isModelIdentifier(node, text) {
  if (!Object.hasOwn(nativeFactModels, text)) return false;
  const parent = node.parent;
  if (parent.type === "BinaryExpression") return parent.left.name === "model";
  if (parent.type === "CallExpression") return ["rowInGameSyncScope", "fact"].includes(parent.callee.name);
  return (
    parent.type === "ArrayExpression" &&
    parent.parent.type === "ForOfStatement" &&
    parent.parent.left.declarations?.[0]?.id.name === "model"
  );
}

const copiedPhraseRule = ({ short }) => ({
  meta: {
    type: "problem",
    schema: [],
    messages: {
      [COPY]:
        "One source per fact: this string is a player phrase the words table holds. Read it from the table " +
        "(kit/words.ts or @bibliothecadao/types' words), so a reworded phrase cannot break the test.",
      [STAND_IN]:
        "A test checks what the code says: expect.any(String) checks nothing. Read the phrase from the words table, " +
        "or match the shape the value must have.",
    },
  },
  create: (context) => {
    const feedsFixtures = TEST_FILE.test(context.filename ?? "");
    const isChecked = (node) => {
      if (!feedsFixtures) return true;
      const ancestors = context.sourceCode.getAncestors(node);
      if (ancestors.some(isExpectation)) return true;
      const parent = ancestors.at(-1);
      if (isTitle(node, parent)) return false;
      return !ancestors.some((ancestor, index) => isInputValue(ancestor, ancestors[index + 1] ?? node));
    };
    const copies = (text) =>
      short ? copiesAPhrase(PHRASES, text) && !copiesAPhrase(LONG_PHRASES, text) : copiesAPhrase(LONG_PHRASES, text);
    const check = (node, text) => {
      if (copies(text) && isChecked(node) && !isModelIdentifier(node, text)) context.report({ node, messageId: COPY });
    };
    return {
      CallExpression(node) {
        if (short) return;
        const { callee } = node;
        const isAny =
          callee.type === "MemberExpression" && callee.object.name === "expect" && callee.property.name === "any";
        if (isAny && node.arguments[0]?.type === "Identifier" && node.arguments[0].name === "String")
          context.report({ node, messageId: STAND_IN });
      },
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateLiteral(node) {
        if (node.expressions.length === 0) check(node, node.quasis[0].value.cooked ?? "");
      },
    };
  },
});

const WORD_COPY_FILES = [
  "apps/game/src/**/*.test.{ts,tsx}",
  "packages/*/src/**/*.test.{ts,tsx}",
  "apps/game/scripts/**/*.test.mjs",
  "apps/game/scripts/**/*steps*.mjs",
  "apps/game/scripts/client-playtest/steps/*.mjs",
];

const NO_EM_DASH_FILES = [
  "apps/game/src/**/*.{ts,tsx}",
  "packages/core/src/**/*.{ts,tsx}",
  "packages/notifications/src/**/*.{ts,tsx}",
  "packages/identity/src/**/*.{ts,tsx}",
  "packages/types/src/**/*.{ts,tsx}",
];

const NO_EM_DASH_IGNORES = [
  "packages/types/src/words/voice.ts",
  "apps/game/src/shell/generated/patch-notes.ts",
  "**/*.gen.{ts,tsx}",
  "**/*.test.{ts,tsx}",
  "**/*.spec.{ts,tsx}",
];

export const wordCopyGuardConfigs = [
  {
    files: WORD_COPY_FILES,
    ignores: ["packages/types/src/words/**"],
    plugins: {
      words: {
        rules: {
          "no-copied-phrase": copiedPhraseRule({ short: false }),
          "no-short-copied-phrase": copiedPhraseRule({ short: true }),
        },
      },
    },
    rules: { "words/no-copied-phrase": "error", [SHORT_WORD_COPY_RULE]: "error" },
  },
  {
    files: NO_EM_DASH_FILES,
    ignores: NO_EM_DASH_IGNORES,
    plugins: { words: { rules: { "no-em-dash": noEmDash } } },
    rules: { "words/no-em-dash": "error" },
  },
];
