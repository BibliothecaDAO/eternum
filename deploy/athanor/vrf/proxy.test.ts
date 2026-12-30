import { GAME_ENTRYPOINTS } from "../../../packages/value-ledger/src/shard-entrypoints";
import { hash } from "starknet";
import { expect, spyOn, test } from "bun:test";
import { PROXY_NODE_CONNECTIONS, startReadRpc } from "../scripts/read-rpc";
import { accountFrame, identity, invoke } from "./fixtures";
import { STAMP_TAG, type PlayInvoke } from "./transaction";
import { launcherAccountAddress } from "../../../packages/value-ledger/src/shard-accounts";
import { PLAYS_IN_FLIGHT } from "../../../packages/provider/src/play-refusal";

async function fixture(
  result: unknown = { transaction_hash: "0x777" },
  hold?: (tx: PlayInvoke) => Promise<void>,
  stampTime = 0,
) {
  const forwarded: any[] = [],
    stamped: PlayInvoke[] = [];
  const inspected: string[] = [];
  let open = 0;
  let mostOpen = 0;
  let nonce = "0x0";
  let classReply: unknown = { result: identity.accountClassHash };
  let classStatus = 200;
  const classSenders: string[] = [];
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      mostOpen = Math.max(mostOpen, ++open);
      return answer(request).finally(() => open--);
    },
  });
  async function answer(request: Request) {
    const call = await request.json();
    if (call.method === "starknet_getNonce") {
      inspected.push(call.method);
      return Response.json({ result: nonce });
    }
    if (call.method === "starknet_getClassHashAt") {
      inspected.push(call.method);
      classSenders.push(call.params[1]);
      return Response.json(classReply, { status: classStatus });
    }
    await hold?.(call.params[0]);
    forwarded.push(call);
    return Response.json({
      jsonrpc: "2.0",
      id: call.id,
      ...(result instanceof Error
        ? { error: { code: 99, message: result.message, data: { signature: call.params[0].signature } } }
        : { result }),
    });
  }
  const stamper = {
    stamp(tx: PlayInvoke) {
      Bun.sleepSync(stampTime);
      stamped.push(tx);
      return { transactionHash: "0x777", suffix: [STAMP_TAG, "0x1", "0x2", "0x3", "0x4", "0x5"] };
    },
  };
  const proxy = startReadRpc(node.url.origin, 0, identity, stamper, undefined, "127.0.0.1");
  return {
    forwarded,
    stamped,
    inspected,
    classSenders,
    mostOpen: () => mostOpen,
    setClassReply(reply: unknown, status = 200) {
      classReply = reply;
      classStatus = status;
    },
    setNonce(value: string) {
      nonce = value;
    },
    async call(method: string, params: unknown, signal?: AbortSignal) {
      return (
        await fetch(proxy.url, {
          method: "POST",
          signal,
          body: JSON.stringify({ jsonrpc: "2.0", id: 42, method, params }),
        })
      ).json();
    },
    async rawTransaction(transaction: string) {
      return (
        await fetch(proxy.url, {
          method: "POST",
          body: '{"jsonrpc":"2.0","id":42,"method":"starknet_addInvokeTransaction","params":[' + transaction + "]}",
        })
      ).json();
    },
    async batch(transactions: PlayInvoke[]) {
      return (
        await fetch(proxy.url, {
          method: "POST",
          body: JSON.stringify(
            transactions.map((transaction, id) => ({
              jsonrpc: "2.0",
              id,
              method: "starknet_addInvokeTransaction",
              params: [transaction],
            })),
          ),
        })
      ).json();
    },
    close() {
      proxy.stop(true);
      node.stop(true);
    },
  };
}
test("one current-nonce play is stamped and only its hash reaches the device", async () => {
  const f = await fixture();
  try {
    expect(await f.call("starknet_addInvokeTransaction", [invoke()])).toEqual({
      jsonrpc: "2.0",
      id: 42,
      result: { transaction_hash: "0x777" },
    });
    expect(f.forwarded[0].params[0].signature).toEqual([
      ...invoke().signature,
      STAMP_TAG,
      "0x1",
      "0x2",
      "0x3",
      "0x4",
      "0x5",
    ]);
    f.setNonce("0x1");
    expect((await f.call("starknet_addInvokeTransaction", [invoke()])).error).toEqual({
      code: -32010,
      message: "Transaction refused",
      data: { reason: "nonce" },
    });
    expect(f.stamped).toHaveLength(1);
  } finally {
    f.close();
  }
});
test("the launcher and players queue plays only within their plays in flight", async () => {
  const f = await fixture();
  const play = (sender_address: string, nonce: number) => ({
    ...invoke(),
    sender_address,
    nonce: `0x${nonce.toString(16)}`,
  });
  const refused = { code: -32010, message: "Transaction refused", data: { reason: "nonce" } };
  try {
    f.setNonce("0xa");
    const lastInFlight = 10 + PLAYS_IN_FLIGHT - 1;
    for (const sender of [launcherAccountAddress({ ...identity, contracts: { games: identity.games } }), "0x42"]) {
      expect((await f.call("starknet_addInvokeTransaction", [play(sender, lastInFlight)])).result).toEqual({
        transaction_hash: "0x777",
      });
      for (const nonce of [9, lastInFlight + 1])
        expect((await f.call("starknet_addInvokeTransaction", [play(sender, nonce)])).error).toEqual(refused);
    }
    expect(f.stamped.map((tx) => Number(tx.nonce))).toEqual([lastInFlight, lastInFlight]);
  } finally {
    f.close();
  }
});
test("node rejection never leaks a stamped body, proof or backend diagnostic", async () => {
  const f = await fixture(new Error("private transaction diagnostic"));
  try {
    expect(await f.call("starknet_addInvokeTransaction", [invoke()])).toEqual({
      jsonrpc: "2.0",
      id: 42,
      error: { code: -32011, message: "Transaction outcome unknown", data: { transaction_hash: "0x777" } },
    });
  } finally {
    f.close();
  }
});
test("estimates, simulation, nonces past the plays in flight, altered bounds, body and trace reads never get a proof", async () => {
  const f = await fixture();
  try {
    for (const method of ["starknet_estimateFee", "starknet_simulateTransactions"])
      expect((await f.call(method, [[invoke()], [], "pre_confirmed"])).error).toBeDefined();
    for (const method of [
      "starknet_getTransactionByHash",
      "starknet_getBlockWithTxs",
      "starknet_getBlockWithReceipts",
      "starknet_traceTransaction",
      "starknet_traceBlockTransactions",
      "starknet_getTransactionByBlockIdAndIndex",
    ])
      expect((await f.call(method, ["0x777"])).error).toBeDefined();
    for (const tx of [
      { ...invoke(), nonce: `0x${PLAYS_IN_FLIGHT.toString(16)}` },
      { ...invoke(), tip: "0x1" },
      { ...invoke(), calldata: ["0x2", ...invoke().calldata.slice(1)] },
    ])
      expect((await f.call("starknet_addInvokeTransaction", [tx])).error).toBeDefined();
    expect(f.stamped).toHaveLength(0);
    expect(f.forwarded).toHaveLength(0);
  } finally {
    f.close();
  }
});

test("2000 distinct accounts on one IP bypass enrollment limits, which still cap enrollment", async () => {
  const f = await fixture();
  try {
    // Each request stays below the batch cap; the whole burst still drives 2000 accounts.
    const burst = () =>
      Promise.all(
        Array.from({ length: 80 }, (_, batch) =>
          f.batch(
            Array.from({ length: 25 }, (_, index) => ({
              ...invoke(),
              sender_address: `0x${(0x1000 + batch * 25 + index).toString(16)}`,
            })),
          ),
        ),
      );
    const answers = (await burst()).flat();
    expect(answers).toHaveLength(2000);
    expect(f.forwarded).toHaveLength(2000);
    expect(answers.every((answer) => answer.result?.transaction_hash === "0x777")).toBe(true);
    expect(f.stamped).toHaveLength(2000);
    const deploy = {
      ...accountFrame(),
      type: "DEPLOY_ACCOUNT",
      class_hash: identity.accountClassHash,
      constructor_calldata: ["0x42", identity.guardianPublicKey],
      contract_address_salt: "0x42",
      signature: ["0x1", "0x2", "0x3", "0x4", "0x5"],
    };
    for (let index = 0; index < 30; index++)
      expect((await f.call("starknet_addDeployAccountTransaction", [deploy])).result.transaction_hash).toBe("0x777");
    expect((await f.call("starknet_addDeployAccountTransaction", [deploy])).error.code).toBe(-32005);
    expect(f.stamped).toHaveLength(2000);
    expect((await burst()).flat().every((answer) => answer.result?.transaction_hash === "0x777")).toBe(true);
    expect(f.forwarded.filter((call) => call.method === "starknet_addInvokeTransaction")).toHaveLength(4000);
    expect(f.stamped).toHaveLength(4000);
    expect(f.inspected.filter((method) => method === "starknet_getNonce")).toHaveLength(4000);
  } finally {
    f.close();
  }
});

const playsOf = (players: number) =>
  Array.from({ length: players }, (_, index) => ({
    ...invoke(),
    sender_address: `0x${(0x1000 + index).toString(16)}`,
  }));
const inBatches = <T>(all: T[]) =>
  Array.from({ length: Math.ceil(all.length / 32) }, (_, batch) => all.slice(batch * 32, (batch + 1) * 32));

test("2,600 players who press at once are all taken, however long their turn takes to come", async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const timed = spyOn(AbortSignal, "timeout").mockImplementation((ms) => timeout(ms === 5000 ? 1000 : ms));
  const f = await fixture(undefined, () => Bun.sleep(100), 1);
  try {
    const answers = (await Promise.all(inBatches(playsOf(2600)).map((plays) => f.batch(plays)))).flat();
    expect(answers.filter((answer) => answer.result?.transaction_hash !== "0x777")).toEqual([]);
    expect(answers).toHaveLength(2600);
    expect(f.forwarded).toHaveLength(2600);
    expect(f.mostOpen()).toBe(PROXY_NODE_CONNECTIONS);
    expect(f.classSenders).toEqual([]);
  } finally {
    timed.mockRestore();
    f.close();
  }
});

test("a player who leaves while waiting in line gets no stamp and no play reaches the node", async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let reached = 0;
  let full!: () => void;
  const lineIsFull = new Promise<void>((resolve) => (full = resolve));
  const f = await fixture(undefined, () => {
    if (++reached === PROXY_NODE_CONNECTIONS) full();
    return held;
  });
  const ahead = inBatches(playsOf(PROXY_NODE_CONNECTIONS)).map((plays) => f.batch(plays));
  try {
    await lineIsFull;
    const leaving = new AbortController();
    const left = f
      .call("starknet_addInvokeTransaction", [invoke()], leaving.signal)
      .catch((error: Error) => error.name);
    await f.rawTransaction("{");
    leaving.abort();
    expect(await left).toBe("AbortError");
    await f.rawTransaction("{");
    release();
    await Promise.all(ahead);
    expect((await f.call("starknet_addInvokeTransaction", playsOf(1))).result.transaction_hash).toBe("0x777");
    expect(f.stamped.map((tx) => tx.sender_address)).not.toContain(invoke().sender_address);
    expect(f.forwarded).toHaveLength(PROXY_NODE_CONNECTIONS + 1);
    expect(f.inspected.filter((method) => method === "starknet_getNonce")).toHaveLength(PROXY_NODE_CONNECTIONS + 1);
  } finally {
    release();
    await Promise.allSettled(ahead);
    f.close();
  }
});

test("one pending dispatch per account refuses overlap while another account proceeds", async () => {
  let release!: () => void, started!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  const f = await fixture(undefined, async (tx) => {
    if (tx.sender_address === "0x42") {
      started();
      await blocked;
    }
  });
  const timeout = setTimeout(release, 1000);
  const pending = f.call("starknet_addInvokeTransaction", [invoke()]);
  try {
    await entered;
    expect((await f.call("starknet_addInvokeTransaction", [invoke()])).error).toEqual({
      code: -32010,
      message: "Transaction refused",
      data: { reason: "in-flight" },
    });
    expect(
      (await f.call("starknet_addInvokeTransaction", [{ ...invoke(), sender_address: "0x43" }])).result
        .transaction_hash,
    ).toBe("0x777");
    release();
    expect((await pending).result.transaction_hash).toBe("0x777");
    expect(f.stamped).toHaveLength(2);
    expect((await f.call("starknet_addInvokeTransaction", [invoke()])).result.transaction_hash).toBe("0x777");
  } finally {
    clearTimeout(timeout);
    release();
    await pending;
    f.close();
  }
});

test("the same endpoint forwards role-guarded administration without a second role or account list", async () => {
  const f = await fixture();
  try {
    for (const entry of GAME_ENTRYPOINTS.filter((entry) => !entry.stamp && entry.name !== "join")) {
      const tx = {
        ...invoke(),
        sender_address: "0x999",
        signature: ["0x2", "0x3"],
        calldata: ["0x1", identity.games, hash.getSelectorFromName(entry.name), "0x1", "0x1"],
      };
      expect(await f.call("starknet_addInvokeTransaction", { invoke_transaction: tx })).toEqual({
        jsonrpc: "2.0",
        id: 42,
        result: { transaction_hash: "0x777" },
      });
      expect(f.forwarded.at(-1).params[0].signature).toEqual(tx.signature);
    }
    expect(f.stamped).toHaveLength(0);
    expect(f.inspected).toHaveLength(0);
    // Seating is command7 through play: its roster permutation must use the authenticated root.
    const settle = invoke();
    settle.calldata[7] = "0x7";
    expect((await f.call("starknet_addInvokeTransaction", [settle])).result.transaction_hash).toBe("0x777");
    expect(f.stamped).toHaveLength(1);
    expect(f.forwarded.at(-1).params[0].signature).toHaveLength(9);
    for (const name of ["join", "create_explorer", "settle_blitz_roster", "set_vrf_public_key", "execute"]) {
      const tx = { ...invoke(), calldata: ["0x1", identity.games, hash.getSelectorFromName(name), "0x1", "0x1"] };
      expect((await f.call("starknet_addInvokeTransaction", [tx])).error).toBeDefined();
    }
  } finally {
    f.close();
  }
});
test("administrative contract refusal uses the fixed error and never returns diagnostics", async () => {
  const f = await fixture(new Error("not launcher diagnostic"));
  try {
    const tx = {
      ...invoke(),
      calldata: ["0x1", identity.games, hash.getSelectorFromName("create_game"), "0x1", "0x1"],
    };
    expect(await f.call("starknet_addInvokeTransaction", [tx])).toEqual({
      jsonrpc: "2.0",
      id: 42,
      error: { code: -32011, message: "Transaction outcome unknown" },
    });
    expect(f.stamped).toHaveLength(0);
  } finally {
    f.close();
  }
});

test("every play reads its account's current nonce and leaves who may play to the contract", async () => {
  const f = await fixture();
  try {
    f.setClassReply({ result: "0x999" });
    expect((await f.call("starknet_addInvokeTransaction", [invoke()])).result.transaction_hash).toBe("0x777");
    f.setNonce("0x1");
    expect((await f.call("starknet_addInvokeTransaction", [invoke()])).error.data.reason).toBe("nonce");
    expect(f.classSenders).toEqual([]);
    expect(f.inspected).toEqual(["starknet_getNonce", "starknet_getNonce"]);
    expect(f.stamped).toHaveLength(1);
  } finally {
    f.close();
  }
});

test("a device is removed only from an account the shard's class answers for, read each time", async () => {
  const f = await fixture();
  const revoke = {
    ...invoke(),
    calldata: ["0x1", invoke().sender_address, hash.getSelectorFromName("revoke_device"), "0x3", "0x1", "0x2", "0x3"],
  };
  const send = () => f.call("starknet_addInvokeTransaction", [revoke]);
  try {
    expect((await send()).result.transaction_hash).toBe("0x777");
    for (const reply of [{ result: "0x999" }, { result: "0x0" }]) {
      f.setClassReply(reply);
      expect((await send()).error.code).toBe(-32601);
    }
    for (const [reply, status] of [
      [{ error: { code: 20 } }, 200],
      [{ result: "not a felt" }, 200],
      [{ result: null }, 200],
      [{ result: identity.accountClassHash }, 503],
      [{ result: identity.accountClassHash, error: { code: 99 } }, 200],
    ] as const) {
      f.setClassReply(reply, status);
      expect((await send()).error.data.reason).toBe("unavailable");
    }
    expect(f.forwarded).toHaveLength(1);
    expect(f.stamped).toHaveLength(0);
  } finally {
    f.close();
  }
});

test("expanding unknown fields refuse only that request and the next play still stamps", async () => {
  const f = await fixture();
  try {
    // 1e30 uses five bytes on the wire and six after JSON reserialization.
    const attack = JSON.stringify({ ...invoke(), unused: [] }).replace(
      '"unused":[]',
      '"unused":[' + Array(192000).fill("1e30").join(",") + "]",
    );
    expect(Buffer.byteLength(attack)).toBeLessThan(1024 * 1024);
    expect((await f.rawTransaction(attack)).error.code).toBe(-32601);
    expect(f.stamped).toHaveLength(0);
    expect((await f.call("starknet_addInvokeTransaction", [invoke()])).result.transaction_hash).toBe("0x777");
    expect(f.stamped).toHaveLength(1);
  } finally {
    f.close();
  }
});

test("oversized invoke batches refuse before account admission or stamping", async () => {
  const f = await fixture();
  try {
    const transactions = Array.from({ length: 33 }, (_, i) => ({
      ...invoke(),
      sender_address: `0x${(i + 1).toString(16)}`,
    }));
    expect((await f.batch(transactions)).error.code).toBe(-32600);
    expect(f.inspected).toEqual([]);
    expect(f.stamped).toEqual([]);
    expect(f.forwarded).toEqual([]);
    expect((await f.call("starknet_addInvokeTransaction", [invoke()])).result.transaction_hash).toBe("0x777");
  } finally {
    f.close();
  }
});

test("play commands admit 256 felts and refuse 257 before stamping", async () => {
  const f = await fixture();
  const command = (length: number) => {
    const tx = invoke();
    tx.calldata = [...tx.calldata.slice(0, 7), ...Array.from({ length }, () => "0x0")];
    tx.calldata[3] = `0x${(length + 3).toString(16)}`;
    tx.calldata[6] = `0x${length.toString(16)}`;
    return tx;
  };
  try {
    expect((await f.call("starknet_addInvokeTransaction", [command(257)])).error.code).toBe(-32601);
    expect(f.inspected).toEqual([]);
    expect(f.stamped).toEqual([]);
    expect(f.forwarded).toEqual([]);
    expect((await f.call("starknet_addInvokeTransaction", [command(256)])).result.transaction_hash).toBe("0x777");
    expect(f.stamped).toHaveLength(1);
  } finally {
    f.close();
  }
});
