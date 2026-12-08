export const IMPORT_BOUNDARY_RULE = "no-restricted-imports";

const BENCH_SCRIPTS = {
  group: ["**/scripts/client-playtest/**"],
  message:
    "The playtest and the device bench drive the client from outside, through DevTools; a player's build never carries their scripts.",
};

const RENDERER = {
  group: ["three", "three/**", "@/three/**", "**/three/**"],
  message:
    "A config holds the game's rules and words; what draws them belongs to the renderer (src/three), so a config, and every page and test that reads one, loads no scene.",
};

const SERVER_MAIL = {
  group: ["./email", "./player-emails", "./email-art.gen"],
  message:
    "The package's root is what the client reads; mail and its art are the servers' own, read from @bibliothecadao/notifications/email and /player-emails.",
};

const CLIENT_SOURCES = "apps/game/src/**/*.{ts,tsx}";
const CONFIG_SOURCES = "apps/game/src/config/**/*.{ts,tsx}";
const TESTS = "**/*.test.{ts,tsx}";

export const importBoundaryGuardConfigs = [
  {
    files: [CLIENT_SOURCES],
    ignores: [TESTS, CONFIG_SOURCES],
    rules: { [IMPORT_BOUNDARY_RULE]: ["error", { patterns: [BENCH_SCRIPTS] }] },
  },
  {
    files: [CONFIG_SOURCES],
    ignores: [TESTS],
    rules: { [IMPORT_BOUNDARY_RULE]: ["error", { patterns: [BENCH_SCRIPTS, RENDERER] }] },
  },
  {
    files: [`apps/game/src/config/${TESTS}`],
    rules: { [IMPORT_BOUNDARY_RULE]: ["error", { patterns: [RENDERER] }] },
  },
  {
    files: ["packages/notifications/src/**/*.ts"],
    ignores: [TESTS, "**/email.ts", "**/player-emails.ts", "**/email-art.gen.ts"],
    rules: { [IMPORT_BOUNDARY_RULE]: ["error", { patterns: [SERVER_MAIL] }] },
  },
];
