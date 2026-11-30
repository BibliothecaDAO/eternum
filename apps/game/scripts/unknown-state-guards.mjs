const MESSAGE_RAW_STORE_HOOK =
  "Do not call useIdentitySessionStore() as a hook outside identity-session.ts: use useIdentitySession() and narrow status first.";

const noRawIdentityStoreHook = {
  meta: { type: "problem", schema: [] },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee?.type === "Identifier" && node.callee.name === "useIdentitySessionStore") {
          context.report({ node, message: MESSAGE_RAW_STORE_HOOK });
        }
      },
    };
  },
};

export const unknownStateGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "apps/game/src/hooks/context/identity-session.ts"],
    plugins: { "unknown-state": { rules: { "no-raw-identity-store-hook": noRawIdentityStoreHook } } },
    rules: { "unknown-state/no-raw-identity-store-hook": "error" },
  },
];
