import { resolve } from "node:path";
import { importFenceRule, SRC } from "./import-fence.mjs";

const FENCES = [
  {
    root: resolve(SRC, "three/debug"),
    specifier: /(?:^|\/)three\/debug(?:\/|$)/,
    message:
      "Production modules cannot import three/debug: keep debug renderers and fixtures inside debug or lab modules.",
  },
  {
    root: resolve(SRC, "testing"),
    specifier: /^@\/testing(?:\/|$)/,
    message: "Production modules cannot import testing: its fixtures serve tests and labs alone.",
  },
];

export const threeDebugGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/game/src/three/debug/**",
      "apps/game/src/ui/features/debug/**",
      "apps/game/src/lab/**",
      "apps/game/src/testing/**",
      "**/*.test.{ts,tsx}",
    ],
    plugins: { "three-debug": { rules: { "no-prod-import": importFenceRule(FENCES) } } },
    rules: { "three-debug/no-prod-import": "error" },
  },
];
