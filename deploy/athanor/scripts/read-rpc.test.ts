import { accountFrame, identity as playIdentity, invoke } from "../vrf/fixtures";
import { expect, test } from "bun:test";
import { PROXY_EXECUTION_SLOTS, startReadRpc } from "./read-rpc";
import { WRITE_METHODS, WRITES_CLOSED_MESSAGE } from "./public-rpc";
import { hash, shortString } from "starknet";
import { playerAccountOn } from "../../../packages/identity/src/account";
import { relayAccountAddress } from "../../../packages/value-ledger/src/shard-accounts";
import type { StampProvider } from "../vrf/native";
import { rpcClientAddress } from "./rpc-client-limit";

const noStamp = {
  stamp() {
    throw new Error("Unexpected stamp");
  },
};

test("public RPC forwards reads but never forwards writes, declares, mixed batches, escaped methods or upgrades", async () => {
  const received: unknown[] = [];
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = await request.json();
      received.push(call);
      return Response.json({ jsonrpc: "2.0", id: call.id, result: "0x123" });
    },
  });
  const proxy = startReadRpc(node.url.origin, 0, playIdentity, noStamp, undefined, "127.0.0.1");
  const url = new URL("/rpc/v0_10_2", proxy.url).href;
  try {
    const call = (method: string) => ({ jsonrpc: "2.0", id: 1, method, params: [] });
    const post = async (payload: unknown) =>
      (await fetch(url, { method: "POST", body: JSON.stringify(payload) })).json();
    expect((await post(call("starknet_chainId"))).result).toBe("0x123");
    for (const method of WRITE_METHODS) {
      expect((await post(call(method))).error.code).toBe(-32601);
      expect((await post([call("starknet_chainId"), call(method)])).error).toEqual(
        expect.objectContaining({ code: -32600, message: "Mixed read and write batch refused" }),
      );
    }
    expect((await post(call("starknet_addDeclareTransaction"))).error.code).toBe(-32601);
    const upgrade = await fetch(url, {
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
      },
    });
    expect(upgrade.status).toBe(403);
    expect(received).toHaveLength(1);
    for (const body of [
      '{"jsonrpc":"2.0","id":1,"method":"starknet_\\u0061ddInvokeTransaction","params":[]}',
      '{"jsonrpc":"2.0","id":1,"method":"starknet_chainId","method":"starknet_addDeclareTransaction","params":[]}',
      '{"jsonrpc":"2.0","id":1,"method":"madara_addInvokeV0Transaction","params":[]}',
    ]) {
      const response = await fetch(url, { method: "POST", body });
      expect((await response.json()).error.code).toBe(-32601);
    }
    expect(received).toHaveLength(1);
    expect(
      await (
        await fetch(url, {
          method: "POST",
          body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "starknet_blockNumber", params: [] }),
        })
      ).json(),
    ).toEqual({ jsonrpc: "2.0", id: 2, result: "0x123" });
    expect(received).toHaveLength(2);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});

test("execution calls past the node's slots wait in line, and one whose caller leaves frees its place", async () => {
  const held = new Map<number, () => void>();
  const awaited = new Map<number, () => void>();
  const calls: Promise<unknown>[] = [];
  let most = 0;
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = await request.json();
      if (call.method === "starknet_call") {
        await new Promise<void>((resolve) => {
          held.set(call.id, resolve);
          most = Math.max(most, held.size);
          awaited.get(call.id)?.();
        });
        held.delete(call.id);
      }
      return Response.json({ jsonrpc: "2.0", id: call.id, result: [`0x${call.id.toString(16)}`] });
    },
  });
  const proxy = startReadRpc(node.url.origin, 0, playIdentity, noStamp, undefined, "127.0.0.1");
  const ask = (id: number, method: string, params: unknown[], signal?: AbortSignal) =>
    fetch(proxy.url, {
      method: "POST",
      signal,
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }).then((response) => response.json());
  const execute = (id: number, signal?: AbortSignal) => {
    const call = ask(
      id,
      "starknet_call",
      [{ contract_address: "0x1", entry_point_selector: "0x2", calldata: [] }, "latest"],
      signal,
    );
    calls.push(call);
    return call;
  };
  const reached = (id: number) =>
    held.has(id) ? Promise.resolve() : new Promise<void>((resolve) => awaited.set(id, resolve));
  const proxyHeardAllBefore = () => ask(1000, "starknet_chainId", []);
  const firstIds = Array.from({ length: PROXY_EXECUTION_SLOTS }, (_, id) => id);
  try {
    const first = firstIds.map((id) => execute(id));
    await Promise.all(firstIds.map(reached));
    const leaving = new AbortController();
    const left = execute(100, leaving.signal).catch((error: Error) => error.name);
    await proxyHeardAllBefore();
    const waiting = execute(101);
    await proxyHeardAllBefore();
    expect([...held.keys()].toSorted((a, b) => a - b)).toEqual(firstIds);
    leaving.abort();
    expect(await left).toBe("AbortError");
    await proxyHeardAllBefore();
    held.get(0)!();
    await reached(101);
    expect(held.has(100)).toBe(false);
    for (const release of held.values()) release();
    const answers = await Promise.all([...first, waiting]);
    expect(answers.map((answer) => answer.result?.[0])).toEqual([...firstIds, 101].map((id) => `0x${id.toString(16)}`));
    expect(most).toBe(PROXY_EXECUTION_SLOTS);
  } finally {
    proxy.stop(true);
    node.stop(true);
    await Promise.allSettled(calls);
  }
});

test("an execution call the node is too busy to run is sent again, never refused to the player", async () => {
  let sent = 0;
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = (await request.json()) as { id: number };
      return ++sent <= 2
        ? Response.json({ jsonrpc: "2.0", id: call.id, error: { code: -32009, message: "Server is busy" } })
        : Response.json({ jsonrpc: "2.0", id: call.id, result: ["0x7"] });
    },
  });
  const proxy = startReadRpc(node.url.origin, 0, playIdentity, noStamp, undefined, "127.0.0.1");
  try {
    const response = await fetch(proxy.url, {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "starknet_call",
        params: [{ contract_address: "0x1", entry_point_selector: "0x2", calldata: [] }, "latest"],
      }),
    });
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 5, result: ["0x7"] });
    expect(sent).toBe(3);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});

test("a browser may keep the RPC's CORS preflight for two hours", async () => {
  const proxy = startReadRpc("http://127.0.0.1:1", 0, playIdentity, noStamp, undefined, "127.0.0.1");
  try {
    const preflight = await fetch(new URL("/rpc/v0_10_2", proxy.url), {
      method: "OPTIONS",
      headers: { origin: "https://play.example", "access-control-request-method": "POST" },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-headers")).toBe("Content-Type");
    expect(preflight.headers.get("access-control-max-age")).toBe("7200");
  } finally {
    proxy.stop(true);
  }
});

test("only manifest-bound deploys, a self join and a revocation between player accounts pass the public transaction boundary", async () => {
  const identity = playIdentity;
  const forwarded: string[] = [];
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = await request.json();
      if (call.method === "starknet_getClassHashAt")
        return Response.json({ result: call.params[1] === "0x99" ? "0x999" : identity.accountClassHash });
      forwarded.push(call.method);
      return Response.json({ jsonrpc: "2.0", id: 1, result: { transaction_hash: "0x777" } });
    },
  });
  const proxy = startReadRpc(node.url.origin, 0, identity, noStamp, undefined, "127.0.0.1");
  const deploy = {
    ...accountFrame(),
    type: "DEPLOY_ACCOUNT",
    class_hash: "0x123",
    constructor_calldata: ["0x42", "0x456"],
    contract_address_salt: "0x42",
    signature: ["0x1", "0x2", "0x3", "0x4", "0x5"],
  };
  const join = {
    ...accountFrame(),
    type: "INVOKE",
    sender_address: "0x42",
    calldata: ["0x1", "0x42", hash.starknetKeccak("is_device").toString(), "0x1", "0x1"],
    signature: deploy.signature,
  };
  const revoke = {
    ...join,
    calldata: ["0x1", "0x42", hash.starknetKeccak("revoke_device").toString(), "0x3", "0x1", "0x2", "0x3"],
    signature: ["0x1", "0x2", "0x3"],
  };
  const relayedRevoke = { ...revoke, calldata: ["0x1", "0x43", ...revoke.calldata.slice(2)] };
  const submit = async (method: string, tx: unknown) =>
    await (
      await fetch(proxy.url, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [tx] }) })
    ).json();
  try {
    for (const tx of [
      { ...deploy, class_hash: "0x999" },
      { ...deploy, constructor_calldata: ["0x42", "0x999"] },
      { ...deploy, contract_address_salt: "0x99" },
    ]) {
      expect((await submit("starknet_addDeployAccountTransaction", tx)).error.code).toBe(-32601);
    }
    for (const tx of [
      { ...join, calldata: ["0x1", "0x99", ...join.calldata.slice(2)] },
      { ...join, calldata: [...join.calldata.slice(0, 2), "0x888", ...join.calldata.slice(3)] },
      { ...join, calldata: ["0x2", ...join.calldata.slice(1), ...join.calldata.slice(1)] },
      { ...join, sender_address: "0x99", calldata: ["0x1", "0x99", ...join.calldata.slice(2)] },
      { ...join, tip: "0x1" },
      { ...join, calldata: ["0x1", "0x43", ...join.calldata.slice(2)] },
      { ...relayedRevoke, sender_address: "0x99" },
      { ...relayedRevoke, calldata: ["0x1", "0x99", ...relayedRevoke.calldata.slice(2)] },
      { ...relayedRevoke, signature: deploy.signature },
    ])
      expect((await submit("starknet_addInvokeTransaction", tx)).error.code).toBe(-32601);
    const { resource_bounds } = accountFrame();
    const priced = { ...resource_bounds, l2_gas: { ...resource_bounds.l2_gas, max_price_per_unit: "0x1" } };
    for (const [method, tx] of [
      ["starknet_addDeployAccountTransaction", deploy],
      ["starknet_addInvokeTransaction", join],
      ["starknet_addInvokeTransaction", revoke],
      ["starknet_addInvokeTransaction", relayedRevoke],
    ] as const)
      expect((await submit(method, { ...tx, resource_bounds: priced })).error.code).toBe(-32601);
    expect(forwarded).toHaveLength(0);
    for (const [method, tx] of [
      ["starknet_addDeployAccountTransaction", deploy],
      ["starknet_addInvokeTransaction", join],
      ["starknet_addInvokeTransaction", revoke],
      ["starknet_addInvokeTransaction", relayedRevoke],
    ] as const) {
      expect((await submit(method, tx)).result.transaction_hash).toBe("0x777");
    }
    expect(
      (await submit("starknet_estimateFee", [{ ...join, version: "0x100000000000000000000000000000003" }])).result,
    ).toBeDefined();
    expect((await submit("starknet_simulateTransactions", [join])).error.code).toBe(-32601);
    const query = { ...join, signature: [], version: "0x100000000000000000000000000000003" };
    const estimate = await fetch(proxy.url, {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "starknet_estimateFee",
        params: { request: [query], simulation_flags: ["SKIP_VALIDATE"], block_id: "pre_confirmed" },
      }),
    });
    expect((await estimate.json()).result).toBeDefined();
    expect((await submit("starknet_addInvokeTransaction", { ...join, signature: [] })).error.code).toBe(-32601);
    expect((await submit("starknet_estimateFee", [query])).error.code).toBe(-32601);
    expect(forwarded).toHaveLength(6);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});

test("a permanent chain takes joins and removals from its relay alone, an account's own upgrade, and an upgraded account's plays", async () => {
  const permanent = { ...playIdentity, chainId: shortString.encodeShortString("REALMS_DEV") };
  const chain = { ...permanent, contracts: { games: permanent.games } };
  const relay = relayAccountAddress(chain);
  const players = new Map(["0x41", "0x42"].map((realmsId) => [playerAccountOn(chain, realmsId), realmsId]));
  const [player, other] = [...players.keys()] as [string, string];
  const forwarded: unknown[] = [];
  let classReads = 0;
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { method, params } = await request.json();
      if (method === "starknet_getNonce") return Response.json({ result: "0x7" });
      if (method === "starknet_getClassHashAt") classReads += 1;
      if (method === "starknet_call")
        return Response.json({ result: [players.get(params[0].contract_address) ?? "0x41"] });
      forwarded.push(params[0]);
      return Response.json({ jsonrpc: "2.0", id: 1, result: { transaction_hash: "0x777" } });
    },
  });
  const stamper = { stamp: () => ({ transactionHash: "0x777", suffix: [] }) } as unknown as StampProvider;
  const proxy = startReadRpc(node.url.origin, 0, permanent, stamper, undefined, "127.0.0.1");
  const send = async (sender_address: string, calldata: string[], changes: object = {}) => {
    const tx = { ...invoke(), sender_address, calldata, nonce: "0x7", ...changes };
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "starknet_addInvokeTransaction", params: [tx] });
    const answer = await (await fetch(proxy.url, { method: "POST", body })).json();
    return answer.result?.transaction_hash ?? answer.error.data?.reason ?? answer.error.code;
  };
  const selector = (name: string) => hash.getSelectorFromName(name);
  const join = ["0x1", permanent.games, selector("join"), "0x4", "0x41", "0xd", "0x5", "0x6"];
  const revoke = ["0x1", player, selector("revoke_device"), "0x3", "0xd", "0x5", "0x6"];
  const upgrade = ["0x1", player, selector("upgrade"), "0x0"];
  const free = invoke().resource_bounds;
  const priced = { resource_bounds: { ...free, l2_gas: { ...free.l2_gas, max_price_per_unit: "0x1" } } };
  const approved = { signature: ["0x1", "0x2", "0x3", "0x4", "0x5"] };
  const refused: [string, string[], object?][] = [
    [player, join],
    [other, revoke],
    [player, revoke],
    [other, upgrade],
    [relay, upgrade],
    [player, upgrade, priced],
    [relay, revoke, priced],
    [relay, join, priced],
    [player, upgrade, approved],
    [player, ["0x1", player, selector("is_device"), "0x1", "0x1"], approved],
    ["0x99", ["0x1", "0x99", selector("upgrade"), "0x0"]],
    [player, ["0x1", permanent.games, selector("upgrade"), "0x0"]],
  ];
  const admitted: [string, string[]][] = [
    [relay, join],
    [relay, revoke],
    [player, upgrade],
    [player, invoke().calldata],
  ];
  try {
    for (const [sender, calldata, changes] of refused) expect(await send(sender, calldata, changes)).toBe(-32601);
    expect(forwarded).toHaveLength(0);
    for (const [sender, calldata] of admitted) expect(await send(sender, calldata)).toBe("0x777");
    expect(await send("0x99", invoke().calldata)).toBe("validation");
    expect(forwarded).toHaveLength(admitted.length);
    expect(classReads).toBe(0);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});

test("only the configured tunnel peer may supply the last forwarded client address", () => {
  const headers = new Headers({ "x-forwarded-for": "10.9.9.9, 203.0.113.7", "cf-connecting-ip": "10.9.9.10" });
  expect(rpcClientAddress("172.19.0.1", "172.19.0.1", headers)).toBe("203.0.113.7");
  expect(rpcClientAddress("198.51.100.9", "172.19.0.1", headers)).toBe("198.51.100.9");
  expect(rpcClientAddress("172.19.0.1", undefined, headers)).toBe("172.19.0.1");
  expect(rpcClientAddress("172.19.0.1", "172.19.0.1", new Headers({ "x-forwarded-for": "203.0.113.7, invalid" }))).toBe(
    "172.19.0.1",
  );
});

test("forged forwarded prefixes cannot reset the trusted client's account request allowance", async () => {
  const proxy = startReadRpc("http://127.0.0.1:1", 0, playIdentity, noStamp, "127.0.0.1", "127.0.0.1");
  const request = (address: string) =>
    fetch(proxy.url, {
      method: "POST",
      headers: { "x-forwarded-for": address },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "starknet_addDeclareTransaction", params: [] }),
    });
  try {
    for (let n = 0; n < 30; n++) expect((await request(`10.0.0.${n}, 203.0.113.7`)).status).toBe(200);
    expect((await request("10.9.9.9, 203.0.113.7")).status).toBe(429);
    expect((await request("10.9.9.9, 203.0.113.8")).status).toBe(200);
  } finally {
    proxy.stop(true);
  }
});

test("operator addresses have no public arbitrary-invoke or estimation exemption", async () => {
  const identity = playIdentity;
  const forwarded: unknown[] = [];
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      forwarded.push(await request.json());
      return Response.json({ jsonrpc: "2.0", id: 1, result: { transaction_hash: "0x777" } });
    },
  });
  const proxy = startReadRpc(node.url.origin, 0, identity, noStamp, undefined, "127.0.0.1");
  const invoke = {
    type: "INVOKE",
    version: "0x3",
    tip: "0x0",
    sender_address: "0x0789",
    calldata: ["0x1", "0xabc", hash.starknetKeccak("execute_gameplay").toString(), "0x1", "0x1"],
    signature: ["0x1", "0x2", "0x3"],
  };
  const submit = async (method: string, params: unknown) =>
    (
      await fetch(proxy.url, {
        method: "POST",
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params, operatorAccountAddress: "0x42" }),
      })
    ).json();
  try {
    expect((await submit("starknet_addInvokeTransaction", { invoke_transaction: invoke })).error.code).toBe(-32601);
    const query = { ...invoke, signature: [], version: "0x100000000000000000000000000000003" };
    expect((await submit("starknet_estimateFee", [[query], ["SKIP_VALIDATE"], "pre_confirmed"])).error.code).toBe(
      -32601,
    );
    for (const sender_address of ["0x42", "0x78a"]) {
      expect((await submit("starknet_addInvokeTransaction", [{ ...invoke, sender_address }])).error.code).toBe(-32601);
      expect(
        (
          await submit("starknet_estimateFee", {
            request: [{ ...query, sender_address }],
            simulation_flags: ["SKIP_VALIDATE"],
            block_id: "pre_confirmed",
          })
        ).error.code,
      ).toBe(-32601);
    }
    expect((await submit("starknet_addInvokeTransaction", [{ ...invoke, tip: "0x1" }])).error.code).toBe(-32601);
    expect((await submit("starknet_estimateFee", [[query], [], "pre_confirmed"])).error.code).toBe(-32601);
    expect(forwarded).toHaveLength(0);
    for (let n = 8; n < 30; n++) await submit("starknet_addInvokeTransaction", [invoke]);
    expect((await submit("starknet_addInvokeTransaction", [invoke])).error.code).toBe(-32005);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});

test("configured proxy names an absent private node without printing credentials or proofs", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { createShardVrfKey } = await import("../vrf/key-file");
  const directory = await mkdtemp(join(tmpdir(), "proxy-startup-"));
  try {
    const point = createShardVrfKey(directory);
    const manifest = join(directory, "native-world.json");
    await writeFile(
      manifest,
      JSON.stringify({
        shard: {
          chainId: "0x1",
          accountClassHash: "0x2",
          guardianPublicKey: "0x3",
          l2GasBound: "0x47868c00",
          vrfPublicKey: point,
        },
        world: { address: "0x77" },
      }),
    );
    const child = Bun.spawn([process.execPath, resolve(import.meta.dir, "read-rpc.ts")], {
      env: {
        NODE_RPC_URL: "http://127.0.0.1:9",
        NATIVE_WORLD_MANIFEST: manifest,
        VRF_KEY_FILE: join(directory, "vrf-key.json"),
        PLAYER_CAPACITY: "2000",
        PORT: "8080",
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [code, output, error] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(code).toBe(1);
    expect(output).toBe("");
    expect(error.trim()).toBe("Private node unavailable");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the public relay can page Games events with the address filter intact", async () => {
  const received: unknown[] = [];
  const page = { events: [], continuation_token: "next-page" };
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      received.push(await request.json());
      return Response.json({ jsonrpc: "2.0", id: 42, result: page });
    },
  });
  const proxy = startReadRpc(node.url.origin, 0, playIdentity, noStamp, undefined, "127.0.0.1");
  const query = {
    jsonrpc: "2.0",
    id: 42,
    method: "starknet_getEvents",
    params: {
      filter: {
        from_block: { block_number: 10 },
        to_block: { block_number: 20 },
        address: playIdentity.games,
        keys: [[hash.getSelectorFromName("RowSet")]],
        chunk_size: 100,
        continuation_token: "previous-page",
      },
    },
  };
  try {
    const response = await fetch(new URL("/rpc/v0_10_2", proxy.url), { method: "POST", body: JSON.stringify(query) });
    expect((await response.json()).result).toEqual(page);
    expect(received).toEqual([query]);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});

test("read batches stop at 32 calls before any private node request", async () => {
  const received: unknown[] = [];
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = await request.json();
      received.push(call);
      return Response.json({ jsonrpc: "2.0", id: call.id, result: "0x123" });
    },
  });
  const proxy = startReadRpc(node.url.origin, 0, playIdentity, noStamp, undefined, "127.0.0.1");
  const send = async (count: number) =>
    (
      await fetch(proxy.url, {
        method: "POST",
        body: JSON.stringify(
          Array.from({ length: count }, (_, id) => ({ jsonrpc: "2.0", id, method: "starknet_chainId", params: [] })),
        ),
      })
    ).json();
  try {
    expect((await send(33)).error.code).toBe(-32600);
    expect(received).toHaveLength(0);
    expect(await send(32)).toHaveLength(32);
    expect(received).toHaveLength(32);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});

const chainNamed = (name: string) => `0x${Buffer.from(name, "ascii").toString("hex")}`;

test("only a dev chain lets browsers read the RPC's request timings", async () => {
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = await request.json();
      return Response.json({ jsonrpc: "2.0", id: call.id, result: "0x123" });
    },
  });
  try {
    for (const [chain, allowed] of [
      ["REALMS_DEV_2", "*"],
      ["REALMS", null],
    ] as const) {
      const identity = { ...playIdentity, chainId: chainNamed(chain) };
      const proxy = startReadRpc(node.url.origin, 0, identity, noStamp, undefined, "127.0.0.1");
      try {
        const url = new URL("/rpc/v0_10_2", proxy.url);
        const read = await fetch(url, {
          method: "POST",
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "starknet_blockNumber", params: [] }),
        });
        const refused = await fetch(url, { method: "GET" });
        const preflight = await fetch(url, { method: "OPTIONS" });
        for (const response of [read, refused, preflight])
          expect([chain, response.headers.get("timing-allow-origin")]).toEqual([chain, allowed]);
      } finally {
        proxy.stop(true);
      }
    }
  } finally {
    node.stop(true);
  }
});

test("with writes closed for a final backup, every read the value relay makes still reaches the node and every write is refused", async () => {
  const received: { method: string }[] = [];
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = await request.json();
      received.push(call);
      return Response.json({ jsonrpc: "2.0", id: call.id, result: "0x1" });
    },
  });
  let closed = true;
  const proxy = startReadRpc(node.url.origin, 0, playIdentity, noStamp, undefined, "127.0.0.1", () => closed);
  const url = new URL("/rpc/v0_10_2", proxy.url).href;
  const send = async (method: string, params: unknown = []) =>
    (await fetch(url, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  try {
    // The relay's confirmed reads: head, block headers, events and the withdrawal's receipt (shard-rpc.ts).
    const reads = [
      "starknet_chainId",
      "starknet_blockNumber",
      "starknet_getBlockWithTxHashes",
      "starknet_getEvents",
      "starknet_getTransactionReceipt",
      "starknet_call",
    ];
    for (const method of reads) expect((await send(method)).result).toBe("0x1");
    expect(received.map(({ method }) => method)).toEqual(reads);
    for (const method of WRITE_METHODS)
      expect((await send(method, [{}])).error).toEqual({ code: -32010, message: WRITES_CLOSED_MESSAGE });
    expect(received).toHaveLength(reads.length);
    // Reopened, a write is judged by the usual rules again, not refused for the backup.
    closed = false;
    expect((await send("starknet_addInvokeTransaction", [{}])).error?.message).not.toBe(WRITES_CLOSED_MESSAGE);
  } finally {
    proxy.stop(true);
    node.stop(true);
  }
});
