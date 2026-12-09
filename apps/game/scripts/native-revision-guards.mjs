export const NATIVE_REVISION_RULE = "native-read/one-way";

const message =
  "A component that reads native facts beside useNativeRevision draws on every revision of its models: read them through useNativeSelection or useTickSelection (src/hooks/helpers/use-native-facts.ts), which draw only when the value read changes.";

const oneWay = {
  create: (context) => ({
    CallExpression(node) {
      if (node.callee.type === "Identifier" && node.callee.name === "useNativeRevision")
        context.report({ node, message });
    },
  }),
};

export const nativeRevisionGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: ["apps/game/src/**/*.test.{ts,tsx}", "apps/game/src/hooks/helpers/use-native-facts.ts"],
    plugins: { "native-read": { rules: { "one-way": oneWay } } },
    rules: { [NATIVE_REVISION_RULE]: "error" },
  },
];
