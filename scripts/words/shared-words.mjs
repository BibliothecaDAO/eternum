import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";

const REPO = resolve(import.meta.dirname, "../..");
const PACKAGE = "@bibliothecadao/types";
const ENTRIES = [
  "packages/types/src",
  "packages/types/src/index",
  "packages/types/src/words",
  "packages/types/src/words/index",
].map((entry) => resolve(REPO, entry));
const READER = "sharedWords";
const SHADOWED_READER = "sharedWordTable";
const KEYS = new Map(
  Object.entries({
    UNKNOWN: "unknown",
    LORDS: "lords",
    FRAGMENTS: "fragments",
    ANCIENT_SEAL: "ancientSeal",
    TIER_WORDS: "tier",
    SHRINE_USED_LINE: "shrineUsedLine",
    SHRINE_USED: "shrineUsed",
    wellUsedLine: "wellUsedLine",
    POINTS: "points",
    TROOP_WORDS: "troop",
    FRONTIER_TROOP_NAMES: "frontierTroopNames",
    COMBAT_CLASS_WORDS: "combatClass",
    LAYER_NAMES: "layerNames",
    ETERNUM_MAP_NAMES: "eternumMapNames",
    DEEP_CAPTURE_LINES: "deepCaptureLines",
    VICTORY: "victory",
    ARMY_LOST: "armyLost",
    GUARD_HOLDS: "guardHolds",
    ARMY_RELIC_KIND_NAMES: "armyRelicKindNames",
    REVERT_WORDS: "revert",
    AGES: "ages",
    GAME_MODE_NAMES: "gameModeNames",
  }),
);

const parse = (path, text) =>
  ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : undefined);

const splice = (text, edits) =>
  [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce((out, { start, end, insert }) => out.slice(0, start) + insert + out.slice(end), text);

const importsTable = (path, specifier) =>
  specifier === PACKAGE ||
  (specifier.startsWith(".") && ENTRIES.includes(resolve(dirname(path), specifier).replace(/\.(ts|js)$/, "")));

const isTableLoad = (path, node) =>
  node &&
  ts.isAwaitExpression(node) &&
  ts.isCallExpression(node.expression) &&
  node.expression.expression.kind === ts.SyntaxKind.ImportKeyword &&
  ts.isStringLiteral(node.expression.arguments[0]) &&
  importsTable(path, node.expression.arguments[0].text);

const bindingNames = (name, out) => {
  if (ts.isIdentifier(name)) out.push(name);
  else for (const element of name.elements) if (!ts.isOmittedExpression(element)) bindingNames(element.name, out);
};

const tableLoadsOf = (path, sf) => {
  const loads = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && isTableLoad(path, node.initializer))
      loads.push(node.name);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return loads;
};

const declaredNames = (sf, ownImports, ownLoads) => {
  const names = [];
  const visit = (node) => {
    if ((ts.isVariableDeclaration(node) && !ownLoads.has(node.name)) || ts.isParameter(node))
      bindingNames(node.name, names);
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isFunctionExpression(node)) && node.name)
      names.push(node.name);
    if (ts.isImportSpecifier(node) && !ownImports.has(node)) names.push(node.name);
    if ((ts.isImportClause(node) && node.name) || ts.isNamespaceImport(node)) names.push(node.name);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return new Set(names.map((n) => n.text));
};

const isReference = (node) => {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if (ts.isQualifiedName(parent) && parent.right === node) return false;
  if (
    (ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent)) &&
    parent.name === node
  )
    return false;
  if (
    (ts.isMethodDeclaration(parent) || ts.isMethodSignature(parent) || ts.isEnumMember(parent)) &&
    parent.name === node
  )
    return false;
  if (ts.isJsxAttribute(parent) || ts.isImportSpecifier(parent) || ts.isLabeledStatement(parent)) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === node) return false;
  return true;
};

const rewriteLoad = (sf, text, pattern, ownSpecifiers, reader, importedAbove) => {
  const kept = pattern.elements.filter((e) => !ownSpecifiers.has(e)).map((e) => e.getText(sf));
  const hasReader = importedAbove || pattern.elements.some((e) => (e.propertyName ?? e.name).text === READER);
  const readerElement = reader === READER ? READER : `${READER}: ${SHADOWED_READER}`;
  const named = hasReader ? kept : [readerElement, ...kept];
  if (named.length) return { start: pattern.getStart(sf), end: pattern.getEnd(), insert: `{ ${named.join(", ")} }` };
  const statement = pattern.parent.parent.parent;
  const end = statement.getEnd() + (text[statement.getEnd()] === "\n" ? 1 : 0);
  return { start: statement.getStart(sf), end, insert: "" };
};

const rewriteImporter = (path, text, keys) => {
  const sf = parse(path, text);
  const tableImports = sf.statements.filter(
    (s) =>
      ts.isImportDeclaration(s) &&
      importsTable(path, s.moduleSpecifier.text) &&
      !s.importClause?.isTypeOnly &&
      s.importClause?.namedBindings &&
      ts.isNamedImports(s.importClause.namedBindings),
  );
  const moved = new Map();
  const ownSpecifiers = new Set();
  for (const declaration of tableImports) {
    for (const specifier of declaration.importClause.namedBindings.elements) {
      const name = (specifier.propertyName ?? specifier.name).text;
      if (!specifier.isTypeOnly && keys.has(name)) {
        moved.set(specifier.name.text, keys.get(name));
        ownSpecifiers.add(specifier);
      }
    }
  }
  const loads = tableLoadsOf(path, sf);
  for (const pattern of loads) {
    for (const element of pattern.elements) {
      const name = (element.propertyName ?? element.name).text;
      if (keys.has(name)) {
        moved.set(element.name.text, keys.get(name));
        ownSpecifiers.add(element);
      }
    }
  }
  if (moved.size === 0) return { text, changed: false };
  const declared = declaredNames(sf, ownSpecifiers, new Set(loads));
  const shadowed = [...moved.keys()].filter((local) => declared.has(local));
  if (shadowed.length) throw new Error(`${relative(REPO, path)}: ${shadowed.join(", ")} also declared here`);
  const alreadyReads = tableImports.some((d) =>
    d.importClause.namedBindings.elements.some((s) => (s.propertyName ?? s.name).text === READER),
  );
  const reader = declared.has(READER) && !alreadyReads ? SHADOWED_READER : READER;
  const edits = [];
  const visit = (node) => {
    if (loads.includes(node)) return;
    if (ts.isExportSpecifier(node) && moved.has((node.propertyName ?? node.name).text))
      throw new Error(`${relative(REPO, path)}: re-exports ${node.name.text}`);
    if (ts.isIdentifier(node) && moved.has(node.text) && isReference(node)) {
      const access = `${reader}.${moved.get(node.text)}`;
      const insert = ts.isShorthandPropertyAssignment(node.parent) ? `${node.text}: ${access}` : access;
      edits.push({ start: node.getStart(sf), end: node.getEnd(), insert });
    }
    ts.forEachChild(node, visit);
  };
  for (const statement of sf.statements) if (!tableImports.includes(statement)) visit(statement);
  for (const pattern of loads)
    edits.push(rewriteLoad(sf, text, pattern, ownSpecifiers, reader, tableImports.length > 0));
  tableImports.forEach((declaration, index) => {
    const kept = declaration.importClause.namedBindings.elements
      .filter((s) => !ownSpecifiers.has(s))
      .map((s) => s.getText(sf));
    const readerSpecifier = reader === READER ? READER : `${READER} as ${SHADOWED_READER}`;
    const named = index === 0 && !alreadyReads ? [readerSpecifier, ...kept] : kept;
    const insert = named.length
      ? `import { ${named.join(", ")} } from ${declaration.moduleSpecifier.getText(sf)};`
      : "";
    const end = declaration.getEnd() + (insert === "" && text[declaration.getEnd()] === "\n" ? 1 : 0);
    edits.push({ start: declaration.getStart(sf), end, insert });
  });
  return { text: splice(text, edits), changed: true };
};

const files = execFileSync("git", ["ls-files", "apps", "packages", "scripts", "deploy", "config"], {
  cwd: REPO,
  encoding: "utf8",
})
  .split("\n")
  .filter((file) => /\.(tsx?|mjs)$/.test(file) && !file.startsWith("packages/types/src/words/"))
  .map((file) => resolve(REPO, file));
const changed = [];
const refused = [];
for (const file of files) {
  const before = readFileSync(file, "utf8");
  if (!before.includes(PACKAGE) && !before.includes("types/src")) continue;
  try {
    const after = rewriteImporter(file, before, KEYS).text;
    if (after !== before) {
      writeFileSync(file, after);
      changed.push(relative(REPO, file));
    }
  } catch (error) {
    refused.push(error.message);
  }
}
process.stdout.write(`${changed.join("\n")}\n`);
if (refused.length) {
  process.stderr.write(`${refused.join("\n")}\n`);
  process.exitCode = 1;
}
