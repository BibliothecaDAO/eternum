const HASHING = "packages/core/src/utils/hashing.ts";
const HASH_PRIMITIVE =
  /^(computePoseidonHash\w*|computePedersenHash\w*|computeHashOnElements|poseidonHash\w*|pedersen)$/;
const MESSAGE =
  "A Poseidon or Pedersen hash goes through poseidonOf (packages/core/src/utils/hashing.ts), which hashes each input once: a fresh hash on every read froze the map, the chat and the minimap.";

const namesHashPrimitive = (node) =>
  (node.type === "Identifier" && HASH_PRIMITIVE.test(node.name)) ||
  (node.type === "Literal" && typeof node.value === "string" && HASH_PRIMITIVE.test(node.value));

const oneHasher = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    "Identifier, Literal"(node) {
      if (namesHashPrimitive(node)) context.report({ node, message: MESSAGE });
    },
  }),
};

export const hashGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}", "packages/core/src/**/*.{ts,tsx}", "apps/herald/src/**/*.ts"],
    ignores: [HASHING, "**/*.test.{ts,tsx}"],
    plugins: { hashing: { rules: { "one-hasher": oneHasher } } },
    rules: { "hashing/one-hasher": "error" },
  },
];
