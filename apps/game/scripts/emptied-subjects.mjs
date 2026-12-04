import { spawnSync } from "node:child_process";
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const USAGE =
  "usage: node scripts/emptied-subjects.mjs [--root <package>] [--out <report.json>] [test files…]\n" +
  "Reruns each test file with every export of the module it tests replaced by a function returning undefined; a file that still passes tests nothing.";

const COPY = ".emptied-subject.test.";
const SUBJECT_EXTENSIONS = [".ts", ".tsx", ".mjs", ".js", "/index.ts", "/index.tsx"];

const optionAfter = (args, name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};

const readArguments = (args) => {
  const values = new Set([optionAfter(args, "--root"), optionAfter(args, "--out")]);
  return {
    root: resolve(optionAfter(args, "--root", ".")),
    out: resolve(optionAfter(args, "--out", ".context/emptied-subjects.json")),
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

const subjectOf = (root, testFile) => {
  for (const stem of subjectStems(testFile)) {
    const found = SUBJECT_EXTENSIONS.find((extension) => existsSync(resolve(root, stem + extension)));
    if (found)
      return {
        file: stem + found,
        specifier: `./${relative(dirname(testFile), stem + found).replace(/\.[^./]+$/, "")}`,
      };
  }
  return null;
};

const importsVi = (source) => /import\s*\{[^}]*\bvi\b[^}]*\}\s*from\s*["']vitest["']/.test(source);

const emptiedHeader = (source, specifier) =>
  [
    importsVi(source) ? "" : 'import { vi } from "vitest";',
    `vi.mock(${JSON.stringify(specifier)}, async (importOriginal) => {`,
    "  const actual = await importOriginal();",
    '  return Object.fromEntries(Object.keys(actual).map((name) => [name, typeof actual[name] === "function" ? function () { return undefined; } : undefined]));',
    "});",
    "",
  ].join("\n");

const copyPathOf = (testFile) => testFile.replace(/\.test\.([^.]+)$/, `${COPY}$1`);

const writeEmptiedCopy = (root, testFile, subject) => {
  const source = readFileSync(resolve(root, testFile), "utf8");
  const copy = copyPathOf(testFile);
  writeFileSync(resolve(root, copy), emptiedHeader(source, subject.specifier) + source);
  return copy;
};

const removeCopies = (root) => {
  for (const copy of globSync(`**/*${COPY}*`, { cwd: root, exclude: (name) => name === "node_modules" }))
    rmSync(resolve(root, copy), { force: true });
};

const runVitest = (root, copies, reportFile) => {
  rmSync(reportFile, { force: true });
  spawnSync("pnpm", ["exec", "vitest", "run", "--reporter=json", `--outputFile=${reportFile}`, ...copies], {
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
  });
  return existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, "utf8")) : { testResults: [] };
};

const verdictOf = (result) => {
  const passed = result.assertionResults.filter((test) => test.status === "passed").length;
  return {
    passed,
    failed: result.assertionResults.length - passed,
    passesEmptied: result.status === "passed" && passed > 0,
  };
};

const judge = (root, copies, vitest) => {
  const byCopy = new Map(vitest.testResults.map((result) => [relative(root, result.name), result]));
  return copies.map(({ testFile, subject, copy }) => {
    const result = byCopy.get(copy);
    return {
      testFile,
      subject: subject.file,
      ...(result ? verdictOf(result) : { passed: 0, failed: 0, passesEmptied: false, notRun: true }),
    };
  });
};

const main = () => {
  const args = process.argv.slice(2);
  if (args.includes("--help")) return console.log(USAGE);
  const { root, out, files } = readArguments(args);
  removeCopies(root);
  const tests = testFilesOf(root, files).map((testFile) => ({ testFile, subject: subjectOf(root, testFile) }));
  const withSubject = tests.filter(({ subject }) => subject !== null);
  const copies = withSubject.map((test) => ({ ...test, copy: writeEmptiedCopy(root, test.testFile, test.subject) }));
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
        copies.map(({ copy }) => copy),
        `${out}.vitest.json`,
      ),
    );
    const passing = verdicts.filter(({ passesEmptied }) => passesEmptied);
    const report = {
      root: relative(process.cwd(), root) || ".",
      testFiles: tests.length,
      withoutSubject: tests.filter(({ subject }) => subject === null).map(({ testFile }) => testFile),
      emptied: verdicts.length,
      passesEmptied: passing.map(({ testFile, subject, passed }) => ({ testFile, subject, passed })),
      notRun: verdicts.filter(({ notRun }) => notRun).map(({ testFile }) => testFile),
      files: verdicts,
    };
    writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
    for (const { testFile, passed } of report.passesEmptied)
      console.log(`passes emptied: ${testFile} (${passed} tests)`);
    console.log(
      `emptied-subjects: ${report.testFiles} test files, ${report.emptied} with a subject, ${passing.length} pass with it emptied, ${report.notRun.length} not run; report ${out}`,
    );
  } finally {
    cleanUp();
  }
};

main();
