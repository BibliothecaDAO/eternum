import { buildSiwsMessage } from "@realms-world/identity";
import { RpcError, RpcProvider } from "starknet";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ControllerLinkError, verifyWalletOnL2, WalletNotDeployedError } from "./wallet-signature";

const message = buildSiwsMessage({
  address: "0x123",
  chainId: "SN_MAIN",
  domain: "play.realms.party",
  nonce: "nonce",
  uri: "https://play.realms.party",
});
const verify = () =>
  verifyWalletOnL2({
    ENVIRONMENT: "production",
    L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/v2/test",
    MARKETPLACE_API_URL: "https://market.test/api/marketplace",
  })(message, ["0x1", "0x2"], "0x123");
const missingWallet = () => new RpcError({ code: 20, message: "Contract not found" }, "starknet_call", []);

beforeEach(() => {
  vi.spyOn(RpcProvider.prototype, "getChainId").mockResolvedValue("0x534e5f4d41494e");
});
afterEach(() => vi.restoreAllMocks());

it("recognizes an undeployed wallet after the SDK wraps the signature call error", async () => {
  vi.spyOn(RpcProvider.prototype, "callContract").mockRejectedValue(missingWallet());
  const deployment = vi.spyOn(RpcProvider.prototype, "getClassHashAt").mockRejectedValue(missingWallet());
  await expect(verify()).rejects.toBeInstanceOf(WalletNotDeployedError);
  expect(deployment).toHaveBeenCalledWith("0x123");
});

it("does not label an RPC outage or a deployed wallet's failure as an undeployed wallet", async () => {
  vi.spyOn(RpcProvider.prototype, "callContract").mockRejectedValue(new Error("RPC unavailable"));
  const deployment = vi.spyOn(RpcProvider.prototype, "getClassHashAt").mockResolvedValue("0x456");
  await expect(verify()).rejects.toThrow("Signature verification Error");
  deployment.mockRejectedValue(new Error("RPC unavailable"));
  await expect(verify()).rejects.toThrow("RPC unavailable");
});

it("checks a deployed class only after a valid signature and refuses a new Controller link", async () => {
  const call = vi.spyOn(RpcProvider.prototype, "callContract").mockResolvedValue(["0x1"]);
  const deployment = vi.spyOn(RpcProvider.prototype, "getClassHashAt").mockResolvedValue("0x456");
  await expect(verify()).resolves.toBe(true);
  deployment.mockResolvedValue("0x0743c83c41ce99ad470aa308823f417b2141e02e04571f5c0004e743556e7faf");
  await expect(verify()).rejects.toBeInstanceOf(ControllerLinkError);
  deployment.mockRejectedValue(new Error("RPC unavailable"));
  await expect(verify()).rejects.toThrow("RPC unavailable");
  deployment.mockClear();
  call.mockResolvedValue(["0x0"]);
  await expect(verify()).resolves.toBe(false);
  expect(deployment).not.toHaveBeenCalled();
});
