import { openShard } from "@bibliothecadao/eternum/shard";

import { releaseLine } from "../../../../../packages/core/src/test-support/releases";
import { LAB_CHAIN } from "./fixture-game";

const LAB_SCHEMA = "0xlab";

export const openLabShard = () =>
  openShard("https://127.0.0.1:1", LAB_SCHEMA, undefined, {
    version: 1,
    chainId: LAB_CHAIN,
    releases: releaseLine(LAB_SCHEMA, [1]),
    rpcUrl: "https://127.0.0.1:1/rpc",
    accountClassHash: "0x1",
    contracts: { games: "0x1" },
    guardianPublicKey: "0x1",
    l2GasBound: "0x1",
  });
