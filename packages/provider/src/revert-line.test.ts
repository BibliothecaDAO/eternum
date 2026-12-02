import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REVERT_WORDS } from "@bibliothecadao/types";
import type { Abi, AccountInterface } from "starknet";
import { expect, it } from "vitest";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { EternumProvider } from "./index";
import type { TransactionFailedPayload } from "./types";

const WORLD_SOURCES = join(import.meta.dirname, "../../../contracts/l3/world-native/src");

const contractReasons = (): string[] => {
  const files = readdirSync(WORLD_SOURCES, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".cairo"),
  );
  const reasons = files.flatMap((file) =>
    [...readFileSync(join(WORLD_SOURCES, file), "utf8").matchAll(/(?:assert|panic)!\([^"]*"([^"]+)"/g)].map(
      ([, reason]) => reason!,
    ),
  );
  return [...new Set(reasons)];
};

const noticeFor = async (status: "REVERTED" | "REJECTED", revertReason: string): Promise<string> => {
  const provider = new EternumProvider({ world: "0x77" }, "http://127.0.0.1:1", { gameId: 7 });
  provider.setNativeSubmission(async () => ({ transaction_hash: "0x9" }), bindings.commandAbi as Abi);
  provider.setTransactionStreamWaiter(async (hash) => ({ hash, block: 4, status, revertReason }));
  const failed = new Promise<TransactionFailedPayload>((resolve) => provider.on("transactionFailed", resolve));
  await provider.upgrade_realm({ signer: { address: "0x111" } as AccountInterface, realm_entity_id: 1 });
  return (await failed).message;
};

const LINES: readonly string[] = Object.values(REVERT_WORDS);

it("reads the world contract's refusals from its source", () => {
  expect(contractReasons().length).toBeGreaterThan(300);
});

it("never shows a player the contract's own words for a revert or a refusal, only the words table's lines", async () => {
  for (const reason of contractReasons()) {
    const reverted = await noticeFor("REVERTED", `Transaction execution has failed:\n0: Error: "${reason}".\n`);
    const rejected = await noticeFor("REJECTED", reason);
    expect(LINES, reason).toContain(reverted);
    expect(rejected, reason).toBe(reverted);
  }
});

it("keeps a retry line for every refusal the contract words as one to try again", async () => {
  const retries = contractReasons().filter((reason) => /try again/i.test(reason));
  expect(retries.length).toBeGreaterThan(1);
  for (const reason of retries) expect(await noticeFor("REJECTED", reason), reason).not.toBe(REVERT_WORDS.refused);
});

it("gives each line of the table but the general one to a refusal the contract really makes", async () => {
  const reached = new Set<string>();
  for (const reason of contractReasons()) reached.add(await noticeFor("REJECTED", reason));
  expect([...reached].sort()).toEqual([...LINES].sort());
});
