import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { expect, it } from "vitest";

import { importedAtOnce, reachOf } from "./vitest-module-graph.mjs";

const SOURCES = {
  "page.ts": `import { plain } from "./plain"; export const open = () => [plain, import("./scene"), import("./both")];
    export { both } from "./both";`,
  "plain.ts": "export const plain = 1;",
  "both.ts": "export const both = 1;",
  "scene.ts": `import { deep } from "./deep"; export const scene = deep;`,
  "deep.ts": "export const deep = 1;",
};

it.each([{ ssr: false }, { ssr: true }])(
  "follows what vite loads with a page, and not what it loads later: %o",
  async (mode) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "module-graph-")));
    for (const [file, source] of Object.entries(SOURCES)) writeFileSync(join(root, file), source);
    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      server: { middlewareMode: true, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true },
    });
    try {
      for (const file of Object.keys(SOURCES)) await server.transformRequest(`/${file}`, mode);
      const page = server.moduleGraph.getModuleById(join(root, "page.ts"));
      const reached = (follow) => [...reachOf(page, follow)].map(({ url }) => url).toSorted();
      expect(reached()).toEqual(["/both.ts", "/deep.ts", "/page.ts", "/plain.ts", "/scene.ts"]);
      expect(reached(importedAtOnce)).toEqual(["/both.ts", "/page.ts", "/plain.ts"]);
    } finally {
      await server.close();
      rmSync(root, { recursive: true });
    }
  },
);
