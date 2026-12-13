import assert from "node:assert/strict";
import test from "node:test";
import { assertLedgerTreasury, buildRacePlan, fundingCalls, owedByRace, withRaceRewards } from "./race-plan.js";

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
  const funded = plan("fund", { shard: "0x456", game: "7" }, { ...addresses, raceRewards: "0x9" });
  const amount = 2n ** 128n + 1n;
  assert.deepEqual(fundingCalls(funded, amount), [
    { contractAddress: "0x2", entrypoint: "approve", calldata: ["0x9", "0x1", "0x1"] },
    { contractAddress: "0x9", entrypoint: "fund_race", calldata: ["0x456", "7", "0x1", "0x1"] },
  ]);
});

test("sums what a race owes by Aspect, and names an Aspect that is owed nothing", () => {
  const rewards = [
    { home: 5n, aspect: 1, amount: 33n },
    { home: 6n, aspect: 1, amount: 34n },
    { home: 9n, aspect: 3, amount: 100n },
  ];
  assert.deepEqual(owedByRace({ total: 167n, rewards }), {
    total: 167n,
    homes: 3,
    aspects: { Prowess: 67n, Luminary: 0n, Havoc: 100n, Insight: 0n },
  });
});

test("refuses funding before the deploy step wrote the address, and a race without its game or shard", () => {
  const race = { shard: "0x456", game: "7" };
  assert.throws(() => plan("fund", race), /names no raceRewards/);
  const deployed = { ...addresses, raceRewards: "0x9" };
  assert.throws(() => plan("fund", { ...race, game: "0" }, deployed), /--game/);
  assert.throws(() => plan("status", { game: "7" }, deployed), /--shard is required/);
  assert.throws(() => plan("post"), /Unknown race step/);
});

test("writes the deployed address once and refuses to replace another", () => {
  assert.deepEqual(withRaceRewards(addresses, "0x09"), { ...addresses, raceRewards: "0x9" });
  assert.deepEqual(withRaceRewards({ ...addresses, raceRewards: "0x9" }, "0x9").raceRewards, "0x9");
  assert.throws(() => withRaceRewards({ ...addresses, raceRewards: "0x8" }, "0x9"), /already names/);
});
