import { defineConfig } from "tsup";

export default defineConfig({
  // troop-stamina, expeditions and combat-exchange are too: services and the docs read a game's own rules without the
  // client's config state.
  entry: [
    "src/index.ts",
    "src/account/device-signer.ts",
    "src/account/transaction-resource-bounds.ts",
    "src/account/realms-account.ts",
    "src/automation/index.ts",
    "src/utils/biome/biome.ts",
    "src/managers/troop-stamina.ts",
    "src/utils/expeditions.ts",
    "src/utils/combat-exchange.ts",
    "src/utils/starknet-wallet-grant.ts",
    "src/client/index.ts",
    "src/client/shard-reader.ts",
    "src/sync/index.ts",
    "src/sync/model-manifest.ts",
  ],
  target: "esnext",
  platform: "browser",
  format: ["esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  minify: true,
});
