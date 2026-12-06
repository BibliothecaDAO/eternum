const OPENER = "packages/types/src/web-socket.ts";
const MESSAGE =
  "A browser WebSocket opens through openWebSocket (@bibliothecadao/types): its connect deadline frees the one socket a browser lets connect to a host at a time.";

const isWebSocketConstructor = (callee) =>
  (callee.type === "Identifier" && callee.name === "WebSocket") ||
  (callee.type === "MemberExpression" && callee.property.type === "Identifier" && callee.property.name === "WebSocket");

const oneOpener = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    NewExpression(node) {
      if (isWebSocketConstructor(node.callee)) context.report({ node, message: MESSAGE });
    },
  }),
};

export const webSocketGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"],
    ignores: [OPENER, "**/*.test.{ts,tsx}"],
    plugins: { "web-socket": { rules: { "one-opener": oneOpener } } },
    rules: { "web-socket/one-opener": "error" },
  },
];
