import { sharedWords } from "@bibliothecadao/types";
import type { Abi, AccountInterface } from "starknet";
import { expect, it } from "vitest";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { contractRefusals } from "../scripts/contract-refusals.mjs";
import unwordedRefusals from "../scripts/unworded-refusals.json";
import { EternumProvider } from "./index";
import type { TransactionFailedPayload } from "./types";

const noticeFor = async (status: "REVERTED" | "REJECTED", revertReason: string): Promise<string> => {
  const provider = new EternumProvider({ world: "0x77" }, "http://127.0.0.1:1", { gameId: 7 });
  provider.setNativeSubmission(async () => ({ transaction_hash: "0x9" }), bindings.commandAbi as Abi);
  provider.setTransactionStreamWaiter(async (hash) => ({ hash, block: 4, status, revertReason }));
  const failed = new Promise<TransactionFailedPayload>((resolve) => provider.on("transactionFailed", resolve));
  await provider.upgrade_realm({ signer: { address: "0x111" } as AccountInterface, realm_entity_id: 1 });
  return (await failed).message;
};

const LINES: readonly string[] = Object.values(sharedWords.revert);

it("reads the world contract's refusals from its source", () => {
  expect(contractRefusals().length).toBeGreaterThan(300);
});

it("never shows a player the contract's own words for a revert or a refusal, only the words table's lines", async () => {
  for (const reason of contractRefusals()) {
    const reverted = await noticeFor("REVERTED", `Transaction execution has failed:\n0: Error: "${reason}".\n`);
    const rejected = await noticeFor("REJECTED", reason);
    expect(LINES, reason).toContain(reverted);
    expect(rejected, reason).toBe(reverted);
  }
});

it("keeps a retry line for every refusal the contract words as one to try again", async () => {
  const retries = contractRefusals().filter((reason) => /try again/i.test(reason));
  expect(retries.length).toBeGreaterThan(1);
  for (const reason of retries)
    expect(await noticeFor("REJECTED", reason), reason).not.toBe(sharedWords.revert.refused);
});

it("gives each line of the table but the general one to a refusal the contract really makes", async () => {
  const reached = new Set<string>();
  for (const reason of contractRefusals()) reached.add(await noticeFor("REJECTED", reason));
  expect([...reached].sort()).toEqual([...LINES].sort());
});

it("tells a player whose army used its refill today why the next was refused, and that the item is kept", async () => {
  expect(contractRefusals()).toContain("no refill left today");
  expect(await noticeFor("REJECTED", "no refill left today")).toBe(sharedWords.revert.refillsSpent);
});

it("words every refusal the contract newly makes: the unworded ones are only those already known", async () => {
  const known: readonly string[] = unwordedRefusals;
  const unworded: string[] = [];
  for (const reason of contractRefusals())
    if ((await noticeFor("REJECTED", reason)) === sharedWords.revert.refused && !known.includes(reason))
      unworded.push(reason);
  expect(unworded).toEqual([]);
});

it("tells a player who sends an army past the edge of its map why the game refused it", async () => {
  for (const reason of ["outside expedition region", "edge of the map"]) {
    expect(contractRefusals()).toContain(reason);
    expect(await noticeFor("REJECTED", reason)).toBe(sharedWords.revert.mapEdge);
  }
});

it("tells a player whose castle is too low for a building or a research to raise it first", async () => {
  for (const reason of ["building needs a higher realm level", "research needs a higher realm level"]) {
    expect(contractRefusals()).toContain(reason);
    expect(await noticeFor("REJECTED", reason)).toBe(sharedWords.revert.castleFirst);
  }
});

it("tells a player who claims today's quest twice that it was already claimed", async () => {
  expect(contractRefusals()).toContain("daily quest already claimed");
  expect(await noticeFor("REJECTED", "daily quest already claimed")).toBe(sharedWords.revert.questClaimed);
});
