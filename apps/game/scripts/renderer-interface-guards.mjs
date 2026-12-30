import { resolve } from "node:path";
import { importFenceRule, SRC } from "./import-fence.mjs";

export const RENDERER_INTERFACE_RULE = "renderer-interface/no-interface-import";

const message =
  "The renderer (src/three) draws from what it is handed: it imports no React, no store or hook (src/hooks) and no interface code (src/ui). Pass the value in, or keep a shared constant outside src/ui.";

const FENCES = [
  { specifier: /^(?:react|react-dom)(?:\/|$)/, message },
  { root: resolve(SRC, "ui"), specifier: /^@\/ui(?:\/|$)/, message },
  { root: resolve(SRC, "hooks"), specifier: /^@\/hooks(?:\/|$)/, message },
];

export const rendererInterfaceGuardConfigs = [
  {
    files: ["apps/game/src/three/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    plugins: { "renderer-interface": { rules: { "no-interface-import": importFenceRule(FENCES) } } },
    rules: { [RENDERER_INTERFACE_RULE]: "error" },
  },
];
