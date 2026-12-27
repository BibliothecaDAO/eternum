import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { type Plugin, transformWithEsbuild } from "vite";

import { MIST_COLORS } from "../src/tokens";

const FOLDER = resolve(__dirname, "../src/opening-mist");

const scriptOf = async (name: string, define: Record<string, string> = {}): Promise<string> => {
  const file = resolve(FOLDER, name);
  const { code } = await transformWithEsbuild(await readFile(file, "utf8"), file, {
    format: "iife",
    minify: true,
    sourcemap: false,
    define,
  });
  return code.trim();
};

const quoted = async (name: string): Promise<string> =>
  JSON.stringify((await readFile(resolve(FOLDER, name), "utf8")).trim());

const inCloudColours = (shader: string): string =>
  Object.entries(MIST_COLORS.cloud).reduce(
    (written, [name, colour]) => written.replaceAll(`CLOUD_${name.toUpperCase()}`, `vec3(${colour.join(", ")})`),
    shader,
  );

const mistWorker = async (): Promise<string> =>
  scriptOf("mist-worker.ts", {
    VERTEX_SHADER: await quoted("whole-page.vert.glsl"),
    NOISE_SHADER: await quoted("noise.frag.glsl"),
    MIST_SHADER: inCloudColours(await quoted("mist.frag.glsl")),
  });

const markWorker = async (): Promise<string> =>
  scriptOf("mark-worker.ts", {
    VERTEX_SHADER: await quoted("mark.vert.glsl"),
    MARK_SHADER: await quoted("mark.frag.glsl"),
  });

export const openingMistScript = async (): Promise<string> =>
  scriptOf("mist-page.ts", {
    MIST_WORKER: JSON.stringify(await mistWorker()),
    MARK_WORKER: JSON.stringify(await markWorker()),
  });

export const openingMist = () =>
  ({
    name: "opening-mist",
    transformIndexHtml: {
      order: "post" as const,
      handler: async (html: string) =>
        html.replace("<script data-draws-opening-mist></script>", `<script>${await openingMistScript()}</script>`),
    },
  }) satisfies Plugin;
