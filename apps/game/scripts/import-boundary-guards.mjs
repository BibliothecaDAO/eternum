export const IMPORT_BOUNDARY_RULE = "no-restricted-imports";
export const LAZY_PROPERTY_RULE = "no-restricted-properties";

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

const LAZY_COMPONENT = {
  name: "react",
  importNames: ["lazy"],
  message:
    "A component loads with its chunk through lazyComponent (src/utils/lazy-component.ts): a chunk the page reloads for resolves to nothing, and React's own lazy throws on it.",
};

const REACT_LAZY_PROPERTY = { object: "React", property: "lazy", message: LAZY_COMPONENT.message };

const RAW_CLOCK = {
  group: ["**/hooks/helpers/use-block-timestamp"],
  message:
    "The match's frame is drawn whole each time one of its readings changes, so a reading follows what it shows (useTickSelection, useShownDayClock), never the clock's seconds.",
};

const FRAME_SOURCES = "apps/game/src/ui/features/frontier/frame/**/*.{ts,tsx}";
const CLIENT_SOURCES = "apps/game/src/**/*.{ts,tsx}";
const LAZY_COMPONENT_SOURCE = "apps/game/src/utils/lazy-component.ts";
const CONFIG_SOURCES = "apps/game/src/config/**/*.{ts,tsx}";
const TESTS = "**/*.test.{ts,tsx}";

export const importBoundaryGuardConfigs = [
  {
    files: [CLIENT_SOURCES],
    ignores: [TESTS, CONFIG_SOURCES, LAZY_COMPONENT_SOURCE],
    rules: {
      [IMPORT_BOUNDARY_RULE]: ["error", { paths: [LAZY_COMPONENT], patterns: [BENCH_SCRIPTS] }],
      [LAZY_PROPERTY_RULE]: ["error", REACT_LAZY_PROPERTY],
    },
  },
  {
    files: [FRAME_SOURCES],
    ignores: [TESTS],
    rules: {
      [IMPORT_BOUNDARY_RULE]: ["error", { paths: [LAZY_COMPONENT], patterns: [BENCH_SCRIPTS, RAW_CLOCK] }],
    },
  },
  {
    files: [LAZY_COMPONENT_SOURCE],
    rules: { [IMPORT_BOUNDARY_RULE]: ["error", { patterns: [BENCH_SCRIPTS] }] },
  },
  {
    files: [CONFIG_SOURCES],
    ignores: [TESTS],
    rules: {
      [IMPORT_BOUNDARY_RULE]: ["error", { paths: [LAZY_COMPONENT], patterns: [BENCH_SCRIPTS, RENDERER] }],
      [LAZY_PROPERTY_RULE]: ["error", REACT_LAZY_PROPERTY],
    },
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
