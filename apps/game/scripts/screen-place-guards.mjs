import tseslint from "typescript-eslint";

export const SCREEN_PLACE_RULE = "screens/no-measuring";

const SIDES = new Set(["left", "top", "right", "bottom", "width", "height"]);

const message =
  "A screen's test measures nothing: where a part stands or how large it is changes with every redesign. Check what a player reads or can press there. A word or a sign that runs over its frame is caught once, in the interface kit.";

const isNamed = (node, name) => node.type === "MemberExpression" && !node.computed && node.property.name === name;

const isStyledSide = (node) => !node.computed && SIDES.has(node.property.name) && isNamed(node.object, "style");

const isWritten = (node) => node.parent.type === "AssignmentExpression" && node.parent.left === node;

const noMeasuring = {
  create: (context) => ({
    MemberExpression(node) {
      const measures = isStyledSide(node) || isNamed(node, "getBoundingClientRect");
      if (measures && !isWritten(node)) context.report({ node, message });
    },
    'ImportSpecifier[imported.name="UiLayout"]'(node) {
      context.report({ node, message });
    },
  }),
};

export const screenPlaceGuardConfigs = [
  {
    files: ["apps/game/src/{ui,shell,launcher,lab,three/game-ui,three/launcher}/**/*.test.{ts,tsx}"],
    ignores: ["apps/game/src/ui/design-system/**"],
    languageOptions: { parser: tseslint.parser },
    plugins: { screens: { rules: { "no-measuring": noMeasuring } } },
    rules: { [SCREEN_PLACE_RULE]: "error" },
  },
];
