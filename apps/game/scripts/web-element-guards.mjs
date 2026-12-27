export const WEB_ELEMENT_RULE = "web-element/no-web-element";

const STAYS_ON_THE_PAGE = [
  "shell/shop/stripe-checkout.tsx",
  "shell/shop/stripe-loader.ts",
  "shell/shop/card-layer.tsx",
  "ui/shared/error-boundary.tsx",
  "three/game-ui/game-layers.ts",
  "three/ui/ui-mirror.ts",
  "three/ui/ui-view.ts",
].map((file) => `apps/game/src/${file}`);

const NOT_THE_GAME = [
  "**/*.test.{ts,tsx}",
  "**/*test-support.{ts,tsx}",
  "apps/game/src/testing/**",
  "apps/game/src/lab/**",
  "apps/game/src/shell/lab/**",
  "apps/game/src/ui/features/debug/**",
];

const message =
  "The launcher and the match are drawn by three.js: build this from the interface kit (src/three/ui), not from a web element. Only the card company's form, the page that says the game broke (it must show when three.js is what broke), the hidden typing field and the screen readers' layer stay on the page (web-element-guards.mjs).";

const isWebTag = (name) => /^[a-z]/.test(name);

const noWebElement = {
  create: (context) => ({
    "JSXOpeningElement > JSXIdentifier.name"(node) {
      if (isWebTag(node.name)) context.report({ node, message });
    },
    "CallExpression[callee.property.name=/^createElement(NS)?$/], CallExpression[callee.name='createElement']"(node) {
      const tag = node.arguments.find(
        ({ value }) => typeof value === "string" && isWebTag(value) && !value.includes(":"),
      );
      if (tag && tag.value !== "canvas") context.report({ node, message });
    },
    "AssignmentExpression[left.property.name=/^(inner|outer)HTML$/], CallExpression[callee.property.name='insertAdjacentHTML']"(
      node,
    ) {
      context.report({ node, message });
    },
  }),
};

export const webElementGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: [...STAYS_ON_THE_PAGE, ...NOT_THE_GAME],
    plugins: { "web-element": { rules: { "no-web-element": noWebElement } } },
    rules: { [WEB_ELEMENT_RULE]: "error" },
  },
];
