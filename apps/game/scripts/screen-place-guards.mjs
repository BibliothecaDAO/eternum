import tseslint from "typescript-eslint";

export const SCREEN_PLACE_RULE = "screens/no-place-check";

const STYLED_PLACES = new Set(["left", "top", "right", "bottom", "width", "height"]);

const message =
  "This check pins where a screen puts something or how large it is, so every redesign breaks it: check what a player reads or can press there. A word or a sign that runs over its frame is caught once, in the interface kit.";

const isNamed = (node, name) => node.type === "MemberExpression" && !node.computed && node.property.name === name;

const isMeasured = (node) =>
  isNamed(node, "getBoundingClientRect") ||
  (node.type === "MemberExpression" && STYLED_PLACES.has(node.property.name) && isNamed(node.object, "style"));

const readsAPlace = (node, keys) =>
  isMeasured(node) ||
  (keys[node.type] ?? []).some((key) => [node[key]].flat().some((child) => child && readsAPlace(child, keys)));

const noPlaceCheck = {
  create: (context) => ({
    'CallExpression[callee.name="expect"]'(node) {
      const { visitorKeys } = context.sourceCode;
      if (node.arguments.some((subject) => readsAPlace(subject, visitorKeys))) context.report({ node, message });
    },
  }),
};

export const screenPlaceGuardConfigs = [
  {
    files: ["apps/game/src/{ui,shell,launcher,lab,three/game-ui,three/launcher}/**/*.test.{ts,tsx}"],
    ignores: ["apps/game/src/ui/design-system/**"],
    languageOptions: { parser: tseslint.parser },
    plugins: { screens: { rules: { "no-place-check": noPlaceCheck } } },
    rules: { [SCREEN_PLACE_RULE]: "error" },
  },
];
