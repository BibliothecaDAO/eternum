import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";
import { expect, it } from "vitest";

import { wordAt, wordGroupAt, wordTemplateAt } from "./words-table.mjs";

const SELF = fileURLToPath(import.meta.url);
const SCRIPTS = dirname(SELF);
const READERS = new Set(["wordAt", "wordTemplateAt"]);

const scriptFiles = () =>
  readdirSync(SCRIPTS, { recursive: true })
    .filter((file) => file.endsWith(".mjs") && !file.includes("node_modules"))
    .map((file) => join(SCRIPTS, file))
    .filter((file) => file !== SELF);

const callsIn = (file) => {
  const calls = [];
  const visit = (node, insideExpect) => {
    if (!node || typeof node.type !== "string") return;
    const isExpect = node.type === "CallExpression" && node.callee.name === "expect";
    if (node.type === "CallExpression" && READERS.has(node.callee.name) && !insideExpect) calls.push(node);
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent") continue;
      for (const child of Array.isArray(value) ? value : [value]) visit(child, insideExpect || isExpect);
    }
  };
  visit(tseslint.parser.parseForESLint(readFileSync(file, "utf8"), { loc: true }).ast, false);
  return calls.filter((call) => call.arguments.length === (call.callee.name === "wordAt" ? 1 : 2));
};

const pathsOf = (node) => {
  if (node.type === "Literal" && typeof node.value === "string") return [{ path: node.value }];
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) return [{ path: node.quasis[0].value.cooked }];
  if (node.type === "TemplateLiteral") return [{ group: node.quasis[0].value.cooked.replace(/\.$/, "") }];
  if (node.type === "ConditionalExpression") return [...pathsOf(node.consequent), ...pathsOf(node.alternate)];
  return [{ unread: true }];
};

const resolves = (call, { path, group, unread }) => {
  if (unread) return false;
  if (group !== undefined) return wordGroupAt(group) !== null;
  if (call.callee.name === "wordAt") return typeof wordAt(path) === "string";
  const values = call.arguments[1].type === "ArrayExpression" ? call.arguments[1].elements.map(String) : null;
  return values !== null && typeof wordTemplateAt(path, values) === "string";
};

const failing = (file, call) =>
  pathsOf(call.arguments[0]).flatMap((reading) => {
    try {
      if (resolves(call, reading)) return [];
    } catch {}
    return [`${relative(SCRIPTS, file)}:${call.loc.start.line}`];
  });

it("reads every word a script names from the words table, at a path the table holds", () => {
  const calls = scriptFiles().flatMap((file) => callsIn(file).map((call) => [file, call]));
  expect(calls.length).toBeGreaterThan(100);
  expect(calls.flatMap(([file, call]) => failing(file, call))).toEqual([]);
});
