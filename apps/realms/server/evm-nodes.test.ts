import { LAYERSWAP_SOURCES } from "@realms-world/chain";
import { expect, it } from "vitest";

import { evmNodeUrlsOf } from "./evm-nodes";

it("reads every EVM network the shop offers from our own provider, on the one key of EVM_RPC_URL", () => {
  const nodeUrlOf = evmNodeUrlsOf({ EVM_RPC_URL: "https://eth-mainnet.g.alchemy.com/v2/our-key" });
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

it("refuses a missing key or another provider's URL without showing the value", () => {
  for (const EVM_RPC_URL of [
    undefined,
    "",
    "https://eth-mainnet.g.alchemy.com/v2/",
    "http://eth-mainnet.g.alchemy.com/v2/private",
    "https://starknet-mainnet.g.alchemy.com/v2/private",
    "https://ethereum.public.test/private",
  ])
    expect(() => evmNodeUrlsOf({ EVM_RPC_URL } as { EVM_RPC_URL: string })).toThrow(
      /^EVM_RPC_URL requires an HTTPS Alchemy endpoint of an EVM network the shop reads$/,
    );
});
