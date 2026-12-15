import assert from "node:assert/strict";
import test from "node:test";
import { assertLedgerTreasury, buildRacePlan, fundingCalls, withRaceRewards } from "./race-plan.js";

const addresses = { ledger: "0x1", lords: "0x2", treasury: "0x03" };
const environment = { STARKNET_ACCOUNT_ADDRESS: "0x13" };
const plan = (step, options = {}, book = addresses) =>
  buildRacePlan({ step, book: "dev", addresses: book, environment, options });

test("deploys the rewards class bound to the book's ledger and treasury", () => {
  assert.deepEqual(plan("deploy").constructorCalldata, ["0x1", "0x3"]);
  assert.equal(plan("deploy").rewards, null);
  assert.equal(plan("deploy", {}, { ...addresses, raceRewards: "0x9" }).rewards, "0x9");
});

test("refuses a ledger whose stored treasury is not the book's", () => {
  assert.doesNotThrow(() => assertLedgerTreasury(plan("deploy"), "0x3"));
  assert.throws(() => assertLedgerTreasury(plan("deploy"), "0x4"), /stores treasury 0x4/);
});

test("funds a race with one approval and one funding call for the same amount, to the last wei", () => {
  const funded = plan("fund", { shard: "0x456", game: "7", dollars: "1" }, { ...addresses, raceRewards: "0x9" });
  const amount = 2n ** 128n + 1n;
  assert.deepEqual(fundingCalls(funded, amount), [
    { contractAddress: "0x2", entrypoint: "approve", calldata: ["0x9", "0x1", "0x1"] },
    { contractAddress: "0x9", entrypoint: "fund_race", calldata: ["0x456", "7", "0x1", "0x1"] },
  ]);
});

test("funds a race from a whole dollar pool, counted in cents", () => {
  const deployed = { ...addresses, raceRewards: "0x9" };
  assert.equal(plan("fund", { shard: "0x456", game: "7", dollars: "5000" }, deployed).poolCents, 500_000);
  for (const dollars of [undefined, "0", "-1", "2.5"])
    assert.throws(() => plan("fund", { shard: "0x456", game: "7", dollars }, deployed), /--dollars/);
});

test("refuses funding before the deploy step wrote the address, and a race without its game or shard", () => {
  const race = { shard: "0x456", game: "7" };
  assert.throws(() => plan("fund", race), /names no raceRewards/);
  const deployed = { ...addresses, raceRewards: "0x9" };
  assert.throws(() => plan("fund", { ...race, game: "0", dollars: "1" }, deployed), /--game/);
  assert.throws(() => plan("status", { game: "7" }, deployed), /--shard is required/);
  assert.throws(() => plan("post"), /Unknown race step/);
});

test("writes the deployed address once and refuses to replace another", () => {
  assert.deepEqual(withRaceRewards(addresses, "0x09"), { ...addresses, raceRewards: "0x9" });
  assert.deepEqual(withRaceRewards({ ...addresses, raceRewards: "0x9" }, "0x9").raceRewards, "0x9");
  assert.throws(() => withRaceRewards({ ...addresses, raceRewards: "0x8" }, "0x9"), /already names/);
});
