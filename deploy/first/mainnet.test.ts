import { expect, test } from "bun:test";
import { mainnetReader } from "./mainnet";
import { runSteps, type Step } from "./run";

const RPC_URL = "https://rpc.invalid/a-private-key";
const blockAnswer = (init?: RequestInit) =>
  Response.json({ jsonrpc: "2.0", id: JSON.parse(String(init?.body)).id, result: 50 });
const refusal = () => new Response("slow down", { status: 429 });

test("reads asked together are sent one after the other", async () => {
  let open = 0;
  let mostOpen = 0;
  let sent = 0;
  const reader = mainnetReader(RPC_URL, {
    send: async (_url, init) => {
      sent++;
      mostOpen = Math.max(mostOpen, ++open);
      await new Promise((resolve) => setImmediate(resolve));
      open--;
      return blockAnswer(init);
    },
  });
  expect(await Promise.all(Array.from({ length: 10 }, () => reader.getBlockNumber()))).toEqual(Array(10).fill(50));
  expect(sent).toBe(10);
  expect(mostOpen).toBe(1);
});

test("a read refused with 429 is tried again after a longer wait each time, and the next read follows it", async () => {
  const waits: number[] = [];
  let sent = 0;
  const reader = mainnetReader(RPC_URL, {
    send: async (_url, init) => (++sent <= 3 ? refusal() : blockAnswer(init)),
    wait: (ms) => waits.push(ms),
  });
  expect(await Promise.all([reader.getBlockNumber(), reader.getBlockNumber()])).toEqual([50, 50]);
  expect(waits).toEqual([1_000, 2_000, 4_000]);
  expect(sent).toBe(5);
});

test("a read refused four times stops the command at its step, with the reason and without the address", async () => {
  let sent = 0;
  const reader = mainnetReader(RPC_URL, { send: async () => (sent++, refusal()), wait: () => {} });
  const lines: string[] = [];
  const reads: string[] = [];
  const step = (name: string): Step => ({
    name,
    payer: "none",
    cost: "0 STRK",
    inspect: async () => {
      reads.push(name);
      return { done: (await reader.getBlockNumber()) > 0, detail: "" };
    },
    apply: async () => {
      throw new Error("nothing is written after an unread step");
    },
  });
  for (const apply of [false, true])
    await expect(runSteps([step("Ledger setup"), step("later")], apply, (line) => lines.push(line))).rejects.toThrow(
      "429",
    );
  expect(sent).toBe(8);
  expect(reads).toEqual(["Ledger setup", "Ledger setup"]);
  expect(lines[1]).toBe(
    "Ledger setup: could not be read: the mainnet provider refused the read 4 times: too many requests (429); signer none; 0 STRK",
  );
  expect(lines.join()).not.toContain("a-private-key");
});
