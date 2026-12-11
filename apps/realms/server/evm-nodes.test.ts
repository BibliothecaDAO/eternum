import { LAYERSWAP_SOURCES } from "@realms-world/chain";
import { expect, it } from "vitest";

import { evmNodeUrlsOf } from "./evm-nodes";

it("reads every EVM network the shop offers from our own provider, on the one key of L2_RPC_URL", () => {
  const nodeUrlOf = evmNodeUrlsOf({
    ENVIRONMENT: "production",
    L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/our-key",
  });
  const nodes = Object.fromEntries(
    LAYERSWAP_SOURCES.flatMap((source) =>
      source.family === "evm" ? [[source.network, nodeUrlOf(source.network)] as const] : [],
    ),
  );
  expect(nodes).toEqual({
    BASE_MAINNET: "https://base-mainnet.g.alchemy.com/v2/our-key",
    ARBITRUM_MAINNET: "https://arb-mainnet.g.alchemy.com/v2/our-key",
    OPTIMISM_MAINNET: "https://opt-mainnet.g.alchemy.com/v2/our-key",
    POLYGON_MAINNET: "https://polygon-mainnet.g.alchemy.com/v2/our-key",
    ETHEREUM_MAINNET: "https://eth-mainnet.g.alchemy.com/v2/our-key",
    BSC_MAINNET: "https://bnb-mainnet.g.alchemy.com/v2/our-key",
  });
});
