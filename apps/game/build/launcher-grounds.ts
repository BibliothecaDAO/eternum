import { resolve } from "node:path";
import { build, type Plugin } from "vite";

import { resolveRendererViteAliases } from "./renderer-vite-config";

type GroundMaker = typeof import("../src/three/launcher/ground-maker");
type BuiltFiles = Extract<Awaited<ReturnType<typeof build>>, { output: unknown }>;

export type MadeFiles = ReadonlyMap<string, Uint8Array>;

export async function makeLauncherGrounds(root: string): Promise<MadeFiles> {
  const { output } = (await build({
    configFile: false,
    envFile: false,
    root,
    publicDir: false,
    logLevel: "error",
    resolve: { alias: [...resolveRendererViteAliases(), { find: "@", replacement: resolve(root, "src") }] },
    ssr: { noExternal: true },
    build: {
      ssr: "src/three/launcher/ground-maker.ts",
      write: false,
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })) as BuiltFiles;
  const source = Buffer.from(output[0].code).toString("base64");
  const maker = (await import(`data:text/javascript;base64,${source}`)) as GroundMaker;
  return maker.makeGroundFiles();
}

export function servedLauncherGrounds(): Plugin {
  let made: Promise<MadeFiles> | null = null;
  return {
    name: "launcher-grounds",
    apply: "serve",
    configureServer({ config, middlewares }) {
      middlewares.use("/models/grounds", (request, response, next) => {
        made ??= makeLauncherGrounds(config.root);
        made.then((files) => {
          const file = files.get(`grounds${(request.url ?? "").split("?")[0]}`);
          if (!file) return next();
          response.setHeader("Content-Type", "application/octet-stream");
          response.end(file);
        }, next);
      });
    },
  };
}
