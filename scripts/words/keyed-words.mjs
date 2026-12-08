import { readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";

const REPO = resolve(import.meta.dirname, "../..");
const TABLE_FILE = resolve(REPO, "apps/game/src/ui/design-system/kit/words.ts");
const ALIAS = "@/ui/design-system/kit/words";

export const CODE = new Set([
  "tierNumeral",
  "countdownParts",
  "deviceTimeZone",
  "getArmyFoodRequirementLabel",
  "DESKTOP_APP_PLACES",
]);
const RENAMED = { WORDS: "app" };
const TABLE = "en";
const READER = "words";
const SHADOWED_READER = "wordTable";

const parse = (path, text) =>
  ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : undefined);

const isExported = (statement) => statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

const camel = (name) => name.toLowerCase().replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

export const keyFor = (name, names) => {
  if (RENAMED[name]) return RENAMED[name];
  if (!/^[A-Z0-9_]+$/.test(name)) return name;
  if (name.endsWith("_WORDS")) return camel(name.slice(0, -"_WORDS".length));
  return names.has(`${name}_WORDS`) ? `${camel(name)}Word` : camel(name);
};

const exportedWordStatements = (sf) =>
  sf.statements.filter(
    (statement) =>
      ts.isVariableStatement(statement) &&
      isExported(statement) &&
      statement.declarationList.declarations.every((d) => ts.isIdentifier(d.name) && !CODE.has(d.name.text)) &&
      !statement.declarationList.declarations.some((d) => d.name.text === TABLE || d.name.text === READER),
  );

const tableEntriesOf = (sf) => {
  const table = sf.statements
    .filter(ts.isVariableStatement)
    .flatMap((s) => s.declarationList.declarations)
    .find((d) => ts.isIdentifier(d.name) && d.name.text === TABLE);
  if (!table) return { node: null, entries: new Map() };
  let init = table.initializer;
  while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)) init = init.expression;
  const entries = new Map(
    init.properties.map((p) => [
      p.name.getText(),
      ts.isShorthandPropertyAssignment(p) ? p.name.text : p.initializer.getText(),
    ]),
  );
  return { node: init, entries };
};

const splice = (text, edits) =>
  edits
    .sort((a, b) => b.start - a.start)
    .reduce((out, { start, end, insert }) => out.slice(0, start) + insert + out.slice(end), text);

const TAIL = (entries) => `
const ${TABLE} = {
${[...entries].map(([key, name]) => `  ${key}: ${name},`).join("\n")}
} as const;

type Translation<T> = T extends string
  ? string
  : T extends number | boolean | bigint | null | undefined
    ? T
    : T extends (...args: never[]) => unknown
      ? T
      : { [K in keyof T]: Translation<T[K]> };
type Words = Translation<typeof ${TABLE}>;
const TABLES: Record<Language, Words> = { ${TABLE} };
export const ${READER}: Words = TABLES[LANGUAGE];
`;

const HEADER_REPEAT = /(\/\*\*\n \* The client's phrases[\s\S]*?\*\/\n)(?:\1)+/;

export const foldTable = (text) => {
  const sf = parse(TABLE_FILE, text);
  const statements = exportedWordStatements(sf);
  const names = new Set(statements.flatMap((s) => s.declarationList.declarations.map((d) => d.name.text)));
  const { node, entries } = tableEntriesOf(sf);
  const known = new Set(entries.values());
  const added = [...names].filter((name) => !known.has(name));
  const allNames = new Set([...known, ...added]);
  const keyed = added.map((name) => [keyFor(name, allNames), name]);
  const taken = new Map([...entries].map(([key, name]) => [key, name]));
  for (const [key, name] of keyed) {
    if (taken.has(key)) throw new Error(`Two words would share the key ${key}: ${taken.get(key)} and ${name}`);
    taken.set(key, name);
  }
  const edits = statements.map((s) => {
    const exportKeyword = s.modifiers.find((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    return { start: exportKeyword.getStart(sf), end: exportKeyword.getEnd() + 1, insert: "" };
  });
  if (node && keyed.length > 0) {
    const close = node.getEnd() - 1;
    edits.push({ start: close, end: close, insert: keyed.map(([key, name]) => `  ${key}: ${name},\n`).join("") });
  }
  let out = splice(text, edits);
  if (!node) out = `${out.trimEnd()}\n${TAIL(keyed)}`;
  out = out.replace(HEADER_REPEAT, "$1");
  if (!/\bLANGUAGE,\n/.test(out))
    out = out.replace(
      /\n\} from "@bibliothecadao\/types";\n/,
      `\n  type Language,\n  LANGUAGE,\n} from "@bibliothecadao/types";\n`,
    );
  return { text: out, keys: new Map([...taken].map(([key, name]) => [name, key])) };
};

const importsTable = (path, specifier) =>
  specifier === ALIAS ||
  (specifier.startsWith(".") &&
    resolve(dirname(path), specifier).replace(/\.tsx?$/, "") === TABLE_FILE.replace(/\.ts$/, ""));

const bindingNames = (name, out) => {
  if (ts.isIdentifier(name)) out.push(name);
  else for (const element of name.elements) if (!ts.isOmittedExpression(element)) bindingNames(element.name, out);
};

const isDynamicImport = (path, call) =>
  call.expression.kind === ts.SyntaxKind.ImportKeyword &&
  ts.isStringLiteral(call.arguments[0]) &&
  importsTable(path, call.arguments[0].text);

const isViteLoad = (call) => {
  const target = call.arguments[0];
  const last = target && ts.isCallExpression(target) ? target.arguments.at(-1) : undefined;
  return (
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === "ssrLoadModule" &&
    last !== undefined &&
    ts.isStringLiteral(last) &&
    last.text.endsWith(relative(resolve(REPO, "apps"), TABLE_FILE))
  );
};

const isTableLoad = (path, node) =>
  node &&
  ts.isAwaitExpression(node) &&
  ts.isCallExpression(node.expression) &&
  (isDynamicImport(path, node.expression) || isViteLoad(node.expression));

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

export const rewriteImporter = (path, text, keys) => {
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

const WORD_PATH = /\b(wordAt|wordTemplateAt)\(\s*"([A-Za-z0-9_]+)((?:\.[A-Za-z0-9_]+)*)"/g;

const DOTTED_PATH = /"([A-Z][A-Z0-9_]*)((?:\.[A-Za-z0-9_]+)+)"/g;

export const rewriteWordPaths = (text, keys) =>
  text
    .replace(WORD_PATH, (whole, call, name, rest) => (keys.has(name) ? `${call}("${keys.get(name)}${rest}"` : whole))
    .replace(DOTTED_PATH, (whole, name, rest) => (keys.has(name) ? `"${keys.get(name)}${rest}"` : whole));

const run = async () => {
  const { execFileSync } = await import("node:child_process");
  const files = execFileSync("git", ["ls-files", "apps/game/src", "apps/game/scripts", "apps/game-docs"], {
    cwd: REPO,
    encoding: "utf8",
  })
    .split("\n")
    .filter((file) => /\.(tsx?|mjs)$/.test(file))
    .map((file) => resolve(REPO, file))
    .filter((file) => file !== TABLE_FILE);
  const folded = foldTable(readFileSync(TABLE_FILE, "utf8"));
  writeFileSync(TABLE_FILE, folded.text);
  const changed = [relative(REPO, TABLE_FILE)];
  const refused = [];
  for (const file of files) {
    const before = readFileSync(file, "utf8");
    try {
      let after = rewriteImporter(file, before, folded.keys).text;
      if (file.endsWith(".mjs")) after = rewriteWordPaths(after, folded.keys);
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
};

if (process.argv[1] === import.meta.filename) await run();
