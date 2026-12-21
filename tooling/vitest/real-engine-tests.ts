import { fileURLToPath } from "node:url";

const LIMIT_MODULE = fileURLToPath(new URL("./real-engine-limit.ts", import.meta.url));
const ENGINE_IMPORT = /^import\s+(?!type\b)[^;]*?\sfrom\s+["'](?:miniflare|vite|@electric-sql\/pglite)["']/m;

export const realEngineTests = () => ({
  name: "real-engine-tests",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    if (id.includes("/node_modules/") || !ENGINE_IMPORT.test(code)) return null;
    return { code: `${code}\nimport ${JSON.stringify(LIMIT_MODULE)};\n`, map: null };
  },
});
