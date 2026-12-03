export const BENCH_BOUNDARY_RULE = "no-restricted-imports";

const MESSAGE =
  "The playtest and the device bench drive the client from outside, through DevTools; a player's build never carries their scripts.";

export const benchBoundaryGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      [BENCH_BOUNDARY_RULE]: ["error", { patterns: [{ group: ["**/scripts/client-playtest/**"], message: MESSAGE }] }],
    },
  },
];
