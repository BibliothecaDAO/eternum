import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createVitest, getFilePoolName } from "vitest/node";

const GAME_ROOT = fileURLToPath(new URL("..", import.meta.url));

async function poolsVitestPicks(files: string[]): Promise<Record<string, string>> {
  const vitest = await createVitest("test", { root: GAME_ROOT, config: "vitest.config.ts", watch: false });
  try {
    const project = vitest.getCoreWorkspaceProject();
    return Object.fromEntries(files.map((file) => [file, getFilePoolName(project, `${GAME_ROOT}${file}`)]));
  } finally {
    await vitest.close();
  }
}

describe("the client suite's pools", () => {
  it("runs a map test on worker threads and a screen test in a vm context, as vitest resolves the config", async () => {
    const files = [
      "src/three/terrain/terrain-wildlife.test.ts",
      "build/lab-artwork.test.ts",
      "src/shell/news/news.test.tsx",
    ];
    expect(await poolsVitestPicks(files)).toEqual({
      "src/three/terrain/terrain-wildlife.test.ts": "threads",
      "build/lab-artwork.test.ts": "threads",
      "src/shell/news/news.test.tsx": "vmThreads",
    });
  });
});
