import { spawnSync } from "node:child_process";
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import tseslint from "typescript-eslint";

const USAGE =
  "usage: node scripts/emptied-subjects.mjs [--root <package>] [--config <vitest config>] [--out <report.json>] [--every-import] [test files…]\n" +
  "Reruns each test file with every export of the module it tests replaced by a function returning undefined, the module itself never loaded; a test that still passes tests nothing. With --every-import, every module of this package the test imports is emptied at once.";

const COPY = ".emptied-subject.test.";
const SUBJECT_EXTENSIONS = [".ts", ".tsx", ".mjs", ".js", "/index.ts", "/index.tsx"];

const optionAfter = (args, name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};

const readArguments = (args) => {
  const values = new Set([optionAfter(args, "--root"), optionAfter(args, "--out"), optionAfter(args, "--config")]);
  return {
    root: resolve(optionAfter(args, "--root", ".")),
    config: optionAfter(args, "--config"),
    out: resolve(optionAfter(args, "--out", ".context/emptied-subjects.json")),
    everyImport: args.includes("--every-import"),
    files: args.filter((arg) => !arg.startsWith("--") && !values.has(arg)),
  };
};

const testFilesOf = (root, files) =>
  (files.length > 0 ? files : globSync("{src,scripts,server,build}/**/*.test.{ts,tsx,mjs,js}", { cwd: root }))
    .map((file) => relative(root, resolve(root, file)))
    .filter((file) => !file.includes(COPY) && !file.includes("node_modules"));

const subjectStems = (testFile) => {
  const directory = dirname(testFile);
  const parts = basename(testFile)
    .replace(/\.test\.[^.]+$/, "")
    .split(".");
  const stems = parts.map((_, index) => parts.slice(0, parts.length - index).join("."));
  const homes = basename(directory) === "__tests__" ? [dirname(directory)] : [directory];
  return homes.flatMap((home) => stems.map((stem) => join(home, stem)));
};

const fileOf = (root, stem) => {
  const found = SUBJECT_EXTENSIONS.find((extension) => existsSync(resolve(root, stem + extension)));
  return found ? stem + found : null;
};

const syntaxOf = (root, file) =>
  tseslint.parser.parseForESLint(readFileSync(resolve(root, file), "utf8"), {
    sourceType: "module",
    ecmaFeatures: { jsx: /x$/.test(file) },
  }).ast;

const childrenOf = (node) =>
  Object.entries(node)
    .filter(([key]) => key !== "parent")
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter((value) => value && typeof value.type === "string");

const valueImports = (node) => {
  if (node.type === "ImportDeclaration") return node.importKind === "type" ? [] : [node.source.value];
  if (node.type === "ImportExpression" && node.source.type === "Literal") return [node.source.value];
  return childrenOf(node).flatMap(valueImports);
};

const importedFiles = (root, testFile) =>
  valueImports(syntaxOf(root, testFile))
    .filter((specifier) => specifier.startsWith(".") || specifier.startsWith("@/"))
    .map((specifier) =>
      specifier.startsWith("@/")
        ? join("src", specifier.slice(2))
        : join(dirname(testFile), specifier).replace(/\.[cm]?[jt]sx?$/, ""),
    )
    .map((stem) => fileOf(root, stem))
    .filter((file) => file !== null && !/\.test\.|fixture|test-support|\/testing\//.test(file));

const asSubject = (testFile, file) => ({
  file,
  specifier: `./${relative(dirname(testFile), file).replace(/\.[^./]+$/, "")}`,
});

const subjectsOf = (root, testFile, everyImport) => {
  const imported = importedFiles(root, testFile);
  if (everyImport) {
    const every = [...new Set(imported)];
    return every.length > 0 ? every.map((file) => asSubject(testFile, file)) : null;
  }
  const named = subjectStems(testFile)
    .map((stem) => fileOf(root, stem))
    .find((file) => file !== null && imported.includes(file));
  const besides = [...new Set(imported.filter((file) => dirname(file) === dirname(testFile)))];
  const subject = named ?? (besides.length === 1 ? besides[0] : null);
  return subject ? [asSubject(testFile, subject)] : null;
};

const importsVi = (source) => /import\s*\{[^}]*\bvi\b[^}]*\}\s*from\s*["']vitest["']/.test(source);

const CALLABLE = new Set(["ArrowFunctionExpression", "FunctionExpression", "ClassExpression"]);

const declaredExports = (declaration) => {
  if (declaration.type === "VariableDeclaration")
    return declaration.declarations.map(({ id, init }) => ({ name: id.name, callable: CALLABLE.has(init?.type) }));
  if (declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration")
    return [{ name: declaration.id.name, callable: true }];
  if (declaration.type === "TSEnumDeclaration") return [{ name: declaration.id.name, callable: false }];
  return [];
};

const exportsOf = (node) => {
  if (node.type === "ExportDefaultDeclaration") return [{ name: "default", callable: true }];
  if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type") return [];
  if (node.declaration) return declaredExports(node.declaration);
  return node.specifiers
    .filter((specifier) => specifier.exportKind !== "type")
    .map((specifier) => ({ name: specifier.exported.name, callable: true }));
};

const exportNames = (root, file) => syntaxOf(root, file).body.flatMap(exportsOf);

const emptiedMock = (specifier, names) => [
  `vi.mock(${JSON.stringify(specifier)}, () => ({`,
  ...names.map(
    ({ name, callable }) =>
      `  ${JSON.stringify(name)}: ${callable ? "function () { return undefined; }" : "undefined"},`,
  ),
  "}));",
];

const emptiedHeader = (root, source, subjects) =>
  [
    importsVi(source) ? "" : 'import { vi } from "vitest";',
    ...subjects.flatMap(({ file, specifier }) => emptiedMock(specifier, exportNames(root, file))),
    "",
  ].join("\n");

const copyPathOf = (testFile) => testFile.replace(/\.test\.([^.]+)$/, `${COPY}$1`);

const writeEmptiedCopy = (root, testFile, subjects) => {
  const source = readFileSync(resolve(root, testFile), "utf8");
  const copy = copyPathOf(testFile);
  writeFileSync(resolve(root, copy), emptiedHeader(root, source, subjects) + source);
  return copy;
};

const removeCopies = (root) => {
  for (const copy of globSync(`**/*${COPY}*`, { cwd: root, exclude: (name) => name === "node_modules" }))
    rmSync(resolve(root, copy), { force: true });
};

const runVitest = (root, config, copies, reportFile) => {
  rmSync(reportFile, { force: true });
  const configArgs = config ? ["--config", config] : [];
  spawnSync(
    "pnpm",
    ["exec", "vitest", "run", ...configArgs, "--reporter=json", `--outputFile=${reportFile}`, ...copies],
    {
      cwd: root,
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  return existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, "utf8")) : { testResults: [] };
};

const verdictOf = (result) => {
  const passing = result.assertionResults.filter((test) => test.status === "passed");
  return {
    passed: passing.length,
    failed: result.assertionResults.length - passing.length,
    passesEmptied: result.status === "passed" && passing.length > 0,
    testsPassingEmptied: passing.map((test) => test.fullName),
  };
};

const judge = (root, copies, vitest) => {
  const byCopy = new Map(vitest.testResults.map((result) => [relative(root, result.name), result]));
  return copies.map(({ testFile, subjects, copy }) => {
    const result = byCopy.get(copy);
    return {
      testFile,
      subjects: subjects.map(({ file }) => file),
      ...(result
        ? verdictOf(result)
        : { passed: 0, failed: 0, passesEmptied: false, testsPassingEmptied: [], notRun: true }),
    };
  });
};

const main = () => {
  const args = process.argv.slice(2);
  if (args.includes("--help")) return console.log(USAGE);
  const { root, config, out, everyImport, files } = readArguments(args);
  removeCopies(root);
  const tests = testFilesOf(root, files).map((testFile) => ({
    testFile,
    subjects: subjectsOf(root, testFile, everyImport),
  }));
  const withSubject = tests.filter(({ subjects }) => subjects !== null);
  const copies = withSubject.map((test) => ({ ...test, copy: writeEmptiedCopy(root, test.testFile, test.subjects) }));
  const cleanUp = () => removeCopies(root);
  process.on("SIGINT", () => (cleanUp(), process.exit(130)));
  process.on("SIGTERM", () => (cleanUp(), process.exit(143)));
  try {
    mkdirSync(dirname(out), { recursive: true });
    const verdicts = judge(
      root,
      copies,
      runVitest(
        root,
        config,
        copies.map(({ copy }) => copy),
        `${out}.vitest.json`,
      ),
    );
    const passing = verdicts.filter(({ passesEmptied }) => passesEmptied);
    const testsPassing = verdicts.flatMap(({ testFile, testsPassingEmptied }) =>
      testsPassingEmptied.map((test) => ({ testFile, test })),
    );
    const report = {
      root: relative(process.cwd(), root) || ".",
      testFiles: tests.length,
      withoutSubject: tests.filter(({ subjects }) => subjects === null).map(({ testFile }) => testFile),
      emptied: verdicts.length,
      passesEmptied: passing.map(({ testFile, subjects, passed }) => ({ testFile, subjects, passed })),
      testsPassingEmptied: testsPassing,
      notRun: verdicts.filter(({ notRun }) => notRun).map(({ testFile }) => testFile),
      files: verdicts,
    };
    writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
    for (const { testFile, passed } of report.passesEmptied)
      console.log(`passes emptied: ${testFile} (${passed} tests)`);
    for (const { testFile, test } of testsPassing) console.log(`test passes emptied: ${testFile} > ${test}`);
    console.log(
      `emptied-subjects: ${report.testFiles} test files, ${report.emptied} with a subject, ${passing.length} pass with it emptied (${testsPassing.length} single tests do), ${report.notRun.length} not run; report ${out}`,
    );
  } finally {
    cleanUp();
  }
};

main();
