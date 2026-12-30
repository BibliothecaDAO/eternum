import { stat } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { build, type Plugin } from "vite";

import { resolveRendererViteAliases } from "./renderer-vite-config";

type BuiltFiles = Extract<Awaited<ReturnType<typeof build>>, { output: unknown }>;

export type MadeFiles = ReadonlyMap<string, Uint8Array>;

interface GroundMaker {
  makeGroundFiles(): Promise<MadeFiles>;
}

interface MadeGrounds {
  files: MadeFiles;
  sources: readonly string[];
  startedAt: number;
}

export const makeLauncherGrounds = async (root: string): Promise<MadeFiles> => (await makeGrounds(root)).files;

async function makeGrounds(root: string): Promise<MadeGrounds> {
  const startedAt = Date.now();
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
  return { files: await maker.makeGroundFiles(), sources: filesOf(output[0].moduleIds), startedAt };
}

const filesOf = (moduleIds: readonly string[]) => moduleIds.map((id) => id.split("?")[0]!).filter(isAbsolute);

async function codeChangedSince({ sources, startedAt }: MadeGrounds): Promise<boolean> {
  const changed = await Promise.all(
    sources.map((source) =>
      stat(source).then(
        ({ mtimeMs }) => mtimeMs > startedAt,
        () => true,
      ),
    ),
  );
  return changed.includes(true);
}

function groundsOfTheCodeAsItStands(root: string): () => Promise<MadeFiles> {
  let latest: Promise<MadeGrounds> | null = null;
  const forget = (grounds: Promise<MadeGrounds>) => {
    if (latest === grounds) latest = null;
  };
  const make = () => {
    const making = makeGrounds(root);
    making.catch(() => forget(making));
    return making;
  };
  return async () => {
    const held = latest;
    if (held && (await codeChangedSince(await held))) forget(held);
    latest ??= make();
    return (await latest).files;
  };
}

export function servedLauncherGrounds(): Plugin {
  return {
    name: "launcher-grounds",
    apply: "serve",
    configureServer({ config, middlewares }) {
      const currentGrounds = groundsOfTheCodeAsItStands(config.root);
      middlewares.use("/models/grounds", (request, response, next) => {
        currentGrounds().then((files) => {
          const file = files.get(`grounds${(request.url ?? "").split("?")[0]}`);
          if (!file) return next();
          response.setHeader("Content-Type", "application/octet-stream");
          response.end(file);
        }, next);
      });
    },
  };
}
