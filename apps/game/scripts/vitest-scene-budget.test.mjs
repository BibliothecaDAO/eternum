import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SceneReachBudget } from "./vitest-scene-budget.mjs";

const at = (file) => resolve(process.cwd(), file);
const THREE = at("../../node_modules/.pnpm/three@0.188.0/node_modules/three/src/Three.WebGPU.js");
const BASELINE = JSON.parse(readFileSync(new URL("./scene-reach-baseline.json", import.meta.url), "utf8"));

function graphOf(edges) {
  const modules = new Map();
  const moduleOf = (id) => {
    if (!modules.has(id)) modules.set(id, { id, url: id, importedModules: new Set(), transformResult: { code: "" } });
    return modules.get(id);
  };
  for (const [from, to, when] of edges) {
    moduleOf(at(from)).importedModules.add(moduleOf(at(to)));
    moduleOf(at(from)).transformResult.code += when === "late" ? `import("${at(to)}");` : `import "${at(to)}";`;
  }
  return { getModuleById: (id) => modules.get(id) };
}

function run(edges, testFiles) {
  const budget = new SceneReachBudget();
  budget.onInit({ server: { moduleGraph: graphOf(edges) } });
  budget.onFinished(testFiles.map((file) => ({ filepath: at(file) })));
}

describe("the tests that load three.js", () => {
  const exitCodeBefore = process.exitCode;
  afterEach(() => {
    process.exitCode = exitCodeBefore;
    vi.restoreAllMocks();
  });

  it("fails a page test that comes to load three.js and shows the chain it comes through", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    run(
      [
        ["src/ui/zz-new-page.test.tsx", "src/ui/zz-new-page.tsx"],
        ["src/ui/zz-new-page.tsx", "src/three/zz-kit.ts"],
        ["src/three/zz-kit.ts", THREE],
      ],
      ["src/ui/zz-new-page.test.tsx"],
    );
    expect(process.exitCode).toBe(1);
    expect(error.mock.calls[0][0].split("\n").filter((line) => line.startsWith("  "))).toEqual([
      "  src/ui/zz-new-page.test.tsx -> src/ui/zz-new-page.tsx -> src/three/zz-kit.ts -> ../../node_modules/.pnpm/three@0.188.0/node_modules/three/src/Three.WebGPU.js",
    ]);
  });

  it("lets a page test pass whose page loads its scene later, and fails it once the page imports the scene itself", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const page = (when) => [
      ["src/ui/zz-place.test.tsx", "src/ui/zz-place.tsx"],
      ["src/ui/zz-place.tsx", "src/three/zz-scene.ts", when],
      ["src/three/zz-scene.ts", THREE],
    ];
    run(page("late"), ["src/ui/zz-place.test.tsx"]);
    expect([process.exitCode, error.mock.calls.length]).toEqual([exitCodeBefore, 0]);
    run(page("at once"), ["src/ui/zz-place.test.tsx"]);
    expect([process.exitCode, error.mock.calls.length]).toEqual([1, 1]);
  });

  it("fails a page test that awaits its page itself, once that page imports the scene", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    run(
      [
        ["src/ui/zz-awaited.test.tsx", "src/ui/zz-awaited.tsx", "late"],
        ["src/ui/zz-awaited.tsx", "src/three/zz-scene.ts"],
        ["src/three/zz-scene.ts", THREE],
      ],
      ["src/ui/zz-awaited.test.tsx"],
    );
    expect(process.exitCode).toBe(1);
  });

  it("lets a renderer test, a page test that loads no scene and a page test the baseline holds pass, whatever the stylesheet scans", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    run(
      [
        ["src/three/zz-kit.test.ts", "src/three/zz-kit.ts"],
        ["src/three/zz-kit.ts", THREE],
        ["src/ui/zz-plain-page.test.tsx", "src/ui/zz-plain-page.tsx"],
        ["src/ui/zz-plain-page.tsx", "src/index.css"],
        ["src/index.css", "src/three/zz-kit.ts"],
        [BASELINE[0], "src/three/zz-kit.ts"],
      ],
      ["src/three/zz-kit.test.ts", "src/ui/zz-plain-page.test.tsx", BASELINE[0]],
    );
    expect(process.exitCode).toBe(exitCodeBefore);
    expect(error).not.toHaveBeenCalled();
  });
});
