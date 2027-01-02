import { expect, test } from "bun:test";
import { constants, hash } from "starknet";
import { operatorRelease as release } from "../../../packages/identity/src/game-release";
import { realmsAccountAddress } from "../../../packages/identity/src/account";
import { identity, invoke } from "../vrf/fixtures";
import { startReadRpc } from "./read-rpc";

test("the operator can only submit registry enrollment through the shard proxy", async () => {
  const owner = "0x12";
  const account = realmsAccountAddress(owner, release.accountClass, release.registryAddress);
  const credentials = { token: "test-token", address: invoke().sender_address };
  const authorized = `Bearer ${credentials.token}`;
  const forwarded: unknown[] = [];
  let accountClass = release.accountClass;
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = await request.json();
      expect(request.headers.has("authorization")).toBe(false);
      let result: unknown;
      if (call.method === "starknet_getClassHashAt") result = accountClass;
      else if (call.method === "starknet_call") result = [owner];
      else if (call.method === "starknet_chainId") result = release.chainId;
      else {
        forwarded.push(call.params);
        result = { transaction_hash: "0x42" };
      }
      return Response.json({ jsonrpc: "2.0", id: call.id, result });
    },
  });
  const start = (enabled: boolean) =>
    startReadRpc(
      node.url.origin,
      0,
      { ...identity, chainId: release.chainId },
      {
        stamp() {
          throw new Error("unexpected stamp");
        },
      },
      undefined,
      "127.0.0.1",
      undefined,
      enabled ? credentials : undefined,
    );
  const proxy = start(true);
  const disabled = start(false);
  const post = async (call: unknown, authorization = authorized, url = proxy.url) =>
    (
      await fetch(url, { method: "POST", headers: authorization ? { authorization } : {}, body: JSON.stringify(call) })
    ).json();
  const rpc = (method: string, params: unknown) => ({ jsonrpc: "2.0", id: 1, method, params });
  const submit = (calldata: string[], sender_address = credentials.address) =>
    rpc("starknet_addInvokeTransaction", {
      invoke_transaction: { ...invoke(), sender_address, signature: ["0x1", "0x2"], calldata },
    });
  const estimate = (calldata: string[]) =>
    rpc("starknet_estimateFee", {
      request: [{ ...invoke(), version: "0x100000000000000000000000000000003", signature: [], calldata }],
      simulation_flags: ["SKIP_VALIDATE"],
      block_id: "latest",
    });
  const deploy = [
    "0x1",
    constants.LegacyUDC.ADDRESS,
    hash.getSelectorFromName(constants.LegacyUDC.ENTRYPOINT),
    "0x6",
    release.accountClass,
    owner,
    "0x0",
    "0x2",
    owner,
    release.registryAddress,
  ];
  const add = ["0x1", account, hash.getSelectorFromName("add_device"), "0x3", "0x1", "0x2", "0x3"];
  try {
    expect((await post(rpc("starknet_chainId", []))).result).toBe(release.chainId);
    for (const data of [deploy, add]) {
      for (const header of ["", "Bearer fake-token", "Basic test-token"])
        expect((await post(submit(data), header)).error.code).toBe(-32601);
      expect((await post(submit(data), authorized, disabled.url)).error.code).toBe(-32601);
      expect((await post(estimate(data))).error.code).toBe(-32601);
      expect((await post(submit(data))).result).toEqual({ transaction_hash: "0x42" });
    }
    const priced = invoke();
    priced.resource_bounds.l2_gas.max_price_per_unit = "0x186a0";
    const wrongClass = deploy.with(4, "0x123");
    for (const call of [
      submit(wrongClass),
      rpc("starknet_addInvokeTransaction", [{ ...priced, calldata: deploy, signature: ["0x1", "0x2"] }]),
      submit(deploy.with(1, account)),
      submit(deploy.with(5, "0x13")),
      submit(deploy.with(9, identity.games)),
      submit(add, "0x123"),
      submit(add.with(1, identity.games)),
      submit([...add, ...deploy]),
      ...["upgrade", "create_game", "apply_release", "revoke_device"].map((name) =>
        submit(add.with(2, hash.getSelectorFromName(name))),
      ),
      rpc("starknet_simulateTransactions", []),
      rpc("starknet_getEvents", []),
      [submit(add), submit(wrongClass)],
    ])
      expect((await post(call)).error.code).toBe(-32601);
    accountClass = "0x123";
    expect((await post(submit(add))).error.code).toBe(-32601);
    expect(forwarded).toEqual([deploy, add].map((data) => submit(data).params));
  } finally {
    proxy.stop(true);
    disabled.stop(true);
    node.stop(true);
  }
});
