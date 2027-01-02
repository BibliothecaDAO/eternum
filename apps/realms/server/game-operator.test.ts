import { expect, it, vi } from "vitest";
import { hash } from "starknet";
import { realmsAccountAddress } from "@realms-world/identity/account";
import shard from "../../../deploy/release/dev.json";
import RegistryOperator from "./game-operator";
import { operatorRelease } from "../../../packages/identity/src/game-release";

vi.mock("cloudflare:workers", () => ({
  WorkerEntrypoint: class {
    constructor(
      _ctx: unknown,
      readonly env: unknown,
    ) {}
  },
}));

vi.mock("../../../packages/identity/src/game-release", async (importOriginal) => {
  const { operatorRelease } = await importOriginal<typeof import("../../../packages/identity/src/game-release")>();
  const { ec } = await import("starknet");
  return { operatorRelease: { ...operatorRelease, guardian: ec.starkCurve.getStarkKey("0x1") } };
});

it.each(["test-token", ""])(
  "submits a zero-price device addition with the configured HTTPS credential (%s)",
  async (token) => {
    const { accountClass, registryAddress, chainId, guardian, rpc } = operatorRelease;
    const account = realmsAccountAddress("0x12", accountClass, registryAddress);
    const requests: RequestInit[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      requests.push(init);
      const { id, method, params } = JSON.parse(String(init.body));
      const answers: Record<string, unknown> = {
        starknet_chainId: chainId,
        starknet_call:
          params?.request?.entry_point_selector === hash.getSelectorFromName("authentication")
            ? [accountClass, accountClass, guardian]
            : ["0x1"],
        starknet_getNonce: "0x0",
        starknet_addInvokeTransaction: { transaction_hash: "0x42" },
      };
      if (!Object.hasOwn(answers, method)) throw new Error(method);
      return Response.json({ jsonrpc: "2.0", id, result: answers[method] });
    });
    try {
      const operator = new RegistryOperator({} as ExecutionContext, {
        GAME_OPERATOR_RPC_URL: rpc,
        ...(token && { GAME_OPERATOR_RPC_TOKEN: token }),
        GAME_GUARDIAN_KEY: "0x1",
        GAME_SUBMITTER_KEY: "0x2",
        GAME_SUBMITTER_ADDRESS: "0x3",
      });
      expect(await operator.change("0x12", { chainId, account, action: "ADD", deviceKey: "0x4", counter: 1 })).toBe(
        "0x42",
      );
      for (const request of requests) {
        expect(request.redirect).toBe("manual");
        expect(new Headers(request.headers).get("authorization")).toBe(token ? `Bearer ${token}` : null);
      }
      const tx = JSON.parse(String(requests.at(-1)!.body)).params.invoke_transaction;
      expect(tx.tip).toBe("0x0");
      expect(tx.resource_bounds).toEqual({
        l1_gas: { max_amount: "0x0", max_price_per_unit: "0x0" },
        l1_data_gas: { max_amount: "0x0", max_price_per_unit: "0x0" },
        l2_gas: { max_amount: shard.l2_gas_bound, max_price_per_unit: "0x0" },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
