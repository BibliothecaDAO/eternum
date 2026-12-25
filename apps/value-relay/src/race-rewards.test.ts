import { beforeEach, expect, it, vi } from "vitest";
import { response } from "../../../packages/value-ledger/test-support/abi";
import { raceRewardsAbi } from "../../../packages/value-ledger/src/race-rewards-abi";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "../../../packages/value-ledger/src/payout-wallet";
import { CosignerRefusal, CosignerWait } from "./cosigner-client";
import { memoryFinalFacts } from "./final-facts";
import { memoryStorage } from "./fixtures/memory-storage";
import { DurableRelayStore } from "./state";
import { settleFinishedRaces, settleRace, type RaceReceipt, type RaceSettlement } from "./race-rewards";

const rpc = vi.hoisted(() => ({
  read: vi.fn(),
  execute: vi.fn(),
  wait: vi.fn(),
  head: vi.fn(),
  finalHead: vi.fn(),
  batch: vi.fn(),
}));
const shard = vi.hoisted(() => ({ games: vi.fn(), snapshot: vi.fn(), race: vi.fn() }));
vi.mock("@realms-world/value-ledger", async (original) => ({
  ...(await original<typeof import("@realms-world/value-ledger")>()),
  rpcAt: () => ({ callContract: rpc.read, waitForTransaction: rpc.wait }),
  readConfirmedLedgerHead: rpc.head,
  readFinalLedgerHead: rpc.finalHead,
}));
vi.mock("../../../packages/value-ledger/src/rpc", async (original) => ({
  ...(await original<typeof import("../../../packages/value-ledger/src/rpc")>()),
  rpcBatch: rpc.batch,
}));
vi.mock("starknet", async (original) => ({
  ...(await original<typeof import("starknet")>()),
  Account: class {
    execute = rpc.execute;
  },
}));
vi.mock("./frontier-games", () => ({ readFrontierGames: shard.games }));
vi.mock("./race-facts", async (original) => ({
  ...(await original<typeof import("./race-facts")>()),
  readRaceHoldings: shard.race,
}));
vi.mock("./shard-snapshot", async (original) => ({
  ...(await original<typeof import("./shard-snapshot")>()),
  readConfirmedSnapshot: shard.snapshot,
}));

const WEEK = 604_800;
const signature = { r: "0x123", s: "0x456" };
const signed = ["291", "1110"];
const ledger = {
  rpcUrl: "https://ledger.test",
  rewardsAddress: "0x40" as string | null,
  accountAddress: "0x20",
  privateKey: "0x1",
  unfundedIsFault: false,
};
const GLORY = 10n ** 9n;
const reward = (home: bigint, amount: bigint, owner: string) => ({ home, amount, owner });
const holdingsOf = (rewards: readonly ReturnType<typeof reward>[]) => ({
  pools: [{ name: "funded" as const, holdings: rewards.map(({ home, amount }) => ({ home, held: amount * GLORY })) }],
  owners: new Map(rewards.map(({ home, owner }) => [home, BigInt(owner)])),
});
const settlement: RaceSettlement = {
  chainId: "0x2",
  gameId: 7,
  holdings: holdingsOf([reward(5n, 10n, "0xa5"), reward(9n, 20n, "0xa9")]),
};
const owing = (rewards: readonly ReturnType<typeof reward>[]) => ({
  ...settlement,
  holdings: holdingsOf(rewards),
});
const season = (
  state: Partial<Record<"funded" | "pool" | "posted" | "postedAt" | "total" | "paid" | "closed", string>>,
) => {
  const pool = state.total && state.total !== "0" ? state.total : "30";
  const fields = { funded: "1", pool, posted: "0", postedAt: "0", total: "0", paid: "0", closed: "0", ...state };
  return response(raceRewardsAbi, "get_race", {
    funded: fields.funded === "1",
    pool: { low: fields.pool, high: 0 },
    posted: fields.posted === "1",
    posted_at: fields.postedAt,
    total: { low: fields.total, high: 0 },
    paid: { low: fields.paid, high: 0 },
    closed: fields.closed === "1",
  });
};
const posted = (state: Parameters<typeof season>[0] = {}) =>
  season({ posted: "1", postedAt: "1000", total: "30", ...state });
const wallets = new Map<string, string | null>();
const walletsOf = async (owners: readonly string[]) =>
  Object.fromEntries(owners.map((owner) => [owner, wallets.get(owner) ?? null]));
const receipts: RaceReceipt[] = [];
const cosigner = { postRace: vi.fn(), payRace: vi.fn() };
let store: DurableRelayStore;
const ports = {
  cosigner,
  payoutWallets: vi.fn(walletsOf),
  keepReceipt: vi.fn(async (receipt: RaceReceipt) => void receipts.push(receipt)),
  noteAnswers: (answers: Parameters<DurableRelayStore["noteAnswers"]>[0]) => store.noteAnswers(answers),
};
const run = (overrides: Partial<typeof ledger> = {}, owed = settlement) =>
  settleRace({ ...ledger, ...overrides }, owed, ports);
const sentCalls = () =>
  rpc.execute.mock.calls.flatMap(([calls]) => calls as { entrypoint: string; calldata: string[] }[]);
const payOf = (home: string, wallet: string, amount: string) => ({
  contractAddress: "0x40",
  entrypoint: "pay_race",
  calldata: ["2", "7", home, String(BigInt(wallet)), amount, "0", ...signed],
});
const close = { contractAddress: "0x40", entrypoint: "close_race", calldata: ["2", "7"] };

beforeEach(() => {
  vi.resetAllMocks();
  wallets.clear();
  wallets.set("0xa5", "0xb5").set("0xa9", "0xb9");
  receipts.length = 0;
  store = new DurableRelayStore(memoryStorage().storage);
  rpc.head.mockResolvedValue({ number: 10, hash: "0xaa", time: 2000 });
  rpc.read.mockResolvedValue(posted());
  rpc.batch.mockResolvedValue([]);
  rpc.execute.mockResolvedValue({ transaction_hash: "0x77" });
  rpc.wait.mockResolvedValue({ isReverted: () => false });
  cosigner.postRace.mockResolvedValue(signature);
  cosigner.payRace.mockResolvedValue(signature);
  ports.payoutWallets.mockImplementation(walletsOf);
  ports.keepReceipt.mockImplementation(async (receipt: RaceReceipt) => void receipts.push(receipt));
});

it("posts a funded race's total once, under the co-signature, and pays nothing in that pass", async () => {
  rpc.read.mockResolvedValue(season({}));
  expect(await run()).toBeNull();
  expect(rpc.read).toHaveBeenCalledWith({ contractAddress: "0x40", entrypoint: "get_race", calldata: ["2", "7"] }, 10);
  expect(cosigner.postRace).toHaveBeenCalledWith({ shard: "0x2", season: 7, total: "30" });
  expect(sentCalls()).toEqual([
    { contractAddress: "0x40", entrypoint: "post_race", calldata: ["2", "7", "30", "0", ...signed] },
  ]);
  expect(cosigner.payRace).not.toHaveBeenCalled();
});

it("pays every owed home in one transaction, then closes with an empty receipt", async () => {
  expect(await run()).toBeNull();
  expect(cosigner.payRace.mock.calls).toEqual([
    [{ shard: "0x2", season: 7, home: "5", wallet: "0xb5", amount: "10" }],
    [{ shard: "0x2", season: 7, home: "9", wallet: "0xb9", amount: "20" }],
  ]);
  expect(rpc.execute.mock.calls).toEqual([[[payOf("5", "0xb5", "10"), payOf("9", "0xb9", "20")]], [[close]]]);
  expect(receipts).toEqual([{ chainId: "0x2", gameId: 7, closedAt: 2000, unpaid: [] }]);
});

it("pays a home of several pools once, with their sum", async () => {
  const pools = [
    { name: "glory" as const, holdings: [{ home: 5n, held: 1n }] },
    {
      name: "progress" as const,
      holdings: [
        { home: 5n, held: 1n },
        { home: 9n, held: 3n },
      ],
    },
  ];
  const LORDS = 10n ** 18n;
  const [five, nine, total] = [125_000n * LORDS, 75_000n * LORDS, 200_000n * LORDS].map(String) as [
    string,
    string,
    string,
  ];
  const owed = { ...settlement, holdings: { ...settlement.holdings, pools } };
  rpc.read.mockResolvedValue(season({ pool: total }));
  await run({}, owed);
  expect(cosigner.postRace).toHaveBeenCalledWith({ shard: "0x2", season: 7, total });
  rpc.execute.mockClear();
  rpc.read.mockResolvedValue(posted({ total }));
  await run({}, owed);
  expect(rpc.execute.mock.calls).toEqual([[[payOf("5", "0xb5", five), payOf("9", "0xb9", nine)]], [[close]]]);
});

it("resumes from the rewards the class already holds and pays only the rest", async () => {
  rpc.read.mockResolvedValue(posted({ paid: "10" }));
  rpc.batch.mockResolvedValue([
    ["0xb5", "10", "0"],
    ["0x0", "0", "0"],
  ]);
  await run();
  expect(rpc.batch.mock.calls[0]!.slice(0, 2)).toEqual(["https://ledger.test", "starknet_call"]);
  expect(rpc.batch.mock.calls[0]![2].map((call: { request: { calldata: string[] } }) => call.request.calldata)).toEqual(
    [
      ["0x2", "0x7", "0x5"],
      ["0x2", "0x7", "0x9"],
    ],
  );
  expect(rpc.execute.mock.calls).toEqual([[[payOf("9", "0xb9", "20")]], [[close]]]);
});

it("skips an unfunded race on staging and reports it as a fault on production", async () => {
  rpc.read.mockResolvedValue(season({ funded: "0", pool: "0" }));
  expect(await run()).toBeNull();
  expect(await run({ rewardsAddress: null })).toBeNull();
  await expect(run({ unfundedIsFault: true })).rejects.toThrow("race_unfunded");
  await expect(run({ unfundedIsFault: true, rewardsAddress: null })).rejects.toThrow("race_unfunded");
  expect(rpc.execute).not.toHaveBeenCalled();
});

const nobodyOwed: RaceSettlement = {
  ...settlement,
  holdings: {
    pools: (["glory", "progress", "winnersBonus"] as const).map((name) => ({ name, holdings: [] })),
    owners: new Map(),
  },
};

it("ends an unfunded race whose pools are all empty at the Ethereum-accepted block, with no fault and nothing sent", async () => {
  rpc.finalHead.mockResolvedValue({ number: 8, hash: "0x88", time: 1500 });
  rpc.read.mockResolvedValue(season({ funded: "0", pool: "0" }));
  expect(await run({ unfundedIsFault: true }, nobodyOwed)).toEqual({ block: 8, hash: "0x88" });
  expect(await run({ unfundedIsFault: true, rewardsAddress: null }, nobodyOwed)).toBeNull();
  expect(rpc.execute).not.toHaveBeenCalled();
});

it("still reports an unfunded race that owes one pool alone", async () => {
  rpc.read.mockResolvedValue(season({ funded: "0", pool: "0" }));
  const [glory, progress, bonus] = nobodyOwed.holdings.pools;
  const pools = [glory!, { ...progress!, holdings: [{ home: 5n, held: 1n }] }, bonus!];
  const owed = { ...nobodyOwed, holdings: { ...nobodyOwed.holdings, pools } };
  await expect(run({ unfundedIsFault: true }, owed)).rejects.toThrow("race_unfunded");
});

it("returns the money of a funded race that owes nobody: it posts nothing owed, then closes", async () => {
  rpc.read.mockResolvedValue(season({}));
  expect(await run({ unfundedIsFault: true }, nobodyOwed)).toBeNull();
  expect(cosigner.postRace).toHaveBeenCalledWith({ shard: "0x2", season: 7, total: "0" });
  rpc.execute.mockClear();
  rpc.read.mockResolvedValue(posted({ total: "0" }));
  expect(await run({ unfundedIsFault: true }, nobodyOwed)).toBeNull();
  expect(rpc.execute.mock.calls).toEqual([[[close]]]);
});

it("refuses a posted total that is not its own", async () => {
  rpc.read.mockResolvedValue(posted({ total: "29", pool: "30" }));
  await expect(run()).rejects.toThrow("race_post_differs");
  expect(rpc.execute).not.toHaveBeenCalled();
});

it("keeps a home without a payout wallet open, and pays it on a later pass once the wallet exists", async () => {
  wallets.set("0xa9", null);
  await run();
  expect(rpc.execute.mock.calls).toEqual([[[payOf("5", "0xb5", "10")]]]);
  expect(receipts).toEqual([]);
  rpc.read.mockResolvedValue(posted({ paid: "10" }));
  rpc.batch.mockResolvedValue([
    ["0xb5", "10", "0"],
    ["0x0", "0", "0"],
  ]);
  wallets.set("0xa9", "0xb9");
  rpc.execute.mockClear();
  await run();
  expect(rpc.execute.mock.calls).toEqual([[[payOf("9", "0xb9", "20")]], [[close]]]);
});

it.each(["cosigner_account_identity_changed", "cosigner_wallet_differs"] as const)(
  "sweeps what is still unpaid seven days after the post, a co-signer's %s refusal with its reason, and keeps the receipt before closing",
  async (reason) => {
    wallets.set("0xa5", null);
    cosigner.payRace.mockRejectedValue(new CosignerRefusal(reason));
    rpc.head.mockResolvedValue({ number: 10, hash: "0xaa", time: 1000 + WEEK - 1 });
    expect(await run()).toBeNull();
    expect(rpc.execute).not.toHaveBeenCalled();
    rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1000 + WEEK });
    rpc.execute.mockImplementation(async () => {
      expect(receipts).toHaveLength(1);
      return { transaction_hash: "0x77" };
    });
    await run();
    expect(receipts).toEqual([
      {
        chainId: "0x2",
        gameId: 7,
        closedAt: 1000 + WEEK,
        unpaid: [
          { home: "5", owner: "0xa5", amount: "10", reason: "no_payout_wallet" },
          { home: "9", owner: "0xa9", amount: "20", reason },
        ],
      },
    ]);
    expect(rpc.execute.mock.calls).toEqual([[[close]]]);
  },
);

const differs = "cosigner_wallet_differs";
const waitingPrizes = async () =>
  Object.fromEntries((await store.waiting()).map(({ payout, reason, needsPerson }) => [payout, [reason, needsPerson]]));
const prize = (home: string) => `race prize, game 7, home ${home}`;

it("lists a prize refused for good until it is signed or the race closes, never a missing wallet or a wait", async () => {
  const rewards = [reward(5n, 10n, "0xa5"), reward(9n, 20n, "0xa9"), reward(11n, 5n, "0xa9")];
  const pass = () => run({}, owing(rewards));
  rpc.read.mockResolvedValue(posted({ total: "35" }));
  wallets.set("0xa5", null);
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    throw home === "9" ? new CosignerWait() : new CosignerRefusal(differs);
  });
  await pass();
  await pass();
  expect(await waitingPrizes()).toEqual({ [prize("11")]: [differs, true] });
  cosigner.payRace.mockResolvedValue(signature);
  await pass();
  expect(await waitingPrizes()).toEqual({});
  cosigner.payRace.mockRejectedValue(new CosignerRefusal(differs));
  await pass();
  expect(Object.keys(await waitingPrizes())).toEqual([prize("11"), prize("9")]);
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1000 + WEEK });
  await pass();
  expect(await waitingPrizes()).toEqual({});
  expect(receipts[0]!.unpaid.filter(({ reason }) => reason === differs)).toHaveLength(2);
});

it("clears a refused prize the ledger shows paid, though no pass of its own signed it", async () => {
  cosigner.payRace.mockRejectedValue(new CosignerRefusal(differs));
  await run();
  expect(Object.keys(await waitingPrizes())).toEqual([prize("5"), prize("9")]);
  rpc.read.mockResolvedValue(posted({ paid: "10" }));
  rpc.batch.mockResolvedValue([
    ["0xb5", "10", "0"],
    ["0x0", "0", "0"],
  ]);
  await run();
  expect(Object.keys(await waitingPrizes())).toEqual([prize("9")]);
});

it("lists every refused prize though another home's failure or the payment itself ends the pass", async () => {
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    throw home === "5" ? new CosignerRefusal(differs) : new Error("cosigner_unavailable");
  });
  await expect(run()).rejects.toThrow("cosigner_unavailable");
  expect(await waitingPrizes()).toEqual({
    [prize("5")]: [differs, true],
    [prize("9")]: ["cosigner_unavailable", false],
  });
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (home === "5") throw new CosignerRefusal(differs);
    return signature;
  });
  rpc.execute.mockRejectedValue(new Error("rpc down"));
  await expect(run()).rejects.toThrow("rpc down");
  expect(await waitingPrizes()).toEqual({ [prize("5")]: [differs, true] });
});

it("holds a wallet the player relinked between the relay's read and the co-signer's as a retry, never a sweep", async () => {
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (home === "5") return signature;
    wallets.set("0xa9", "0xc9");
    throw new CosignerRefusal("cosigner_wallet_differs");
  });
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1000 + WEEK });
  await expect(run()).rejects.toThrow("cosigner_wallet_differs");
  expect(rpc.execute.mock.calls).toEqual([[[payOf("5", "0xb5", "10")]]]);
  expect(receipts).toEqual([]);
});

it("asks the co-signer for at most twenty homes in a pass while it fails, and reports the failure", async () => {
  const rewards = Array.from({ length: 25 }, (_, index) => reward(BigInt(index + 1), 1n, "0xa5"));
  cosigner.payRace.mockRejectedValue(new Error("cosigner_unavailable"));
  rpc.read.mockResolvedValue(posted({ total: "25" }));
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1000 + WEEK });
  await expect(run({}, owing(rewards))).rejects.toThrow("cosigner_unavailable");
  expect(cosigner.payRace).toHaveBeenCalledTimes(20);
  expect(rpc.execute).not.toHaveBeenCalled();
  expect(receipts).toEqual([]);
});

it("never closes while payout wallets cannot be read, and closes once identity answers", async () => {
  ports.payoutWallets.mockRejectedValue(new Error("identity down"));
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1000 + 2 * WEEK });
  await expect(run()).rejects.toThrow("race_close_awaits_identity");
  expect(rpc.execute).not.toHaveBeenCalled();
  expect(receipts).toEqual([]);
  ports.payoutWallets.mockImplementation(walletsOf);
  await run();
  expect(rpc.execute.mock.calls).toEqual([[[payOf("5", "0xb5", "10"), payOf("9", "0xb9", "20")]], [[close]]]);
  expect(receipts).toEqual([{ chainId: "0x2", gameId: 7, closedAt: 1000 + 2 * WEEK, unpaid: [] }]);
});

it("fails the pass while identity cannot answer inside the claim window too, so an outage is never silent", async () => {
  ports.payoutWallets.mockRejectedValue(new Error("identity down"));
  await expect(run()).rejects.toThrow("race_close_awaits_identity");
  expect(rpc.execute).not.toHaveBeenCalled();
});

it("reads three hundred homes' wallets a hundred at a time and closes with every unpaid one in the receipt", async () => {
  const rewards = Array.from({ length: 300 }, (_, index) =>
    reward(BigInt(index + 1), 1n, `0x${(index + 1).toString(16)}`),
  );
  wallets.clear();
  rpc.read.mockResolvedValue(posted({ total: "300" }));
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1000 + WEEK });
  expect(await run({}, owing(rewards))).toBeNull();
  expect(ports.payoutWallets.mock.calls.map(([owners]) => owners.length)).toEqual([100, 100, 100]);
  expect(cosigner.payRace).not.toHaveBeenCalled();
  expect(receipts).toHaveLength(1);
  expect(receipts[0]!.unpaid.map(({ home }) => Number(home))).toEqual(
    Array.from({ length: 300 }, (_, index) => index + 1),
  );
  expect(new Set(receipts[0]!.unpaid.map(({ reason }) => reason))).toEqual(new Set(["no_payout_wallet"]));
  expect(rpc.execute.mock.calls).toEqual([[[close]]]);
});

it("keeps the race open past the window while one home's wallet waits, and pays the others", async () => {
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (home === "9") throw new CosignerWait();
    return signature;
  });
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1000 + WEEK });
  expect(await run()).toBeNull();
  expect(rpc.execute.mock.calls).toEqual([[[payOf("5", "0xb5", "10")]]]);
  expect(receipts).toEqual([]);
});

it("closes once a wallet's wait would end after the window, with that home unpaid in the receipt, so a wallet relinked every day cannot hold the race open", async () => {
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (home === "9") throw new CosignerWait();
    return signature;
  });
  const waitsOver = 1000 + WEEK + PAYOUT_WALLET_CHANGE_SECONDS;
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: waitsOver - 1 });
  expect(await run()).toBeNull();
  expect(rpc.execute.mock.calls).toEqual([[[payOf("5", "0xb5", "10")]]]);
  expect(receipts).toEqual([]);
  rpc.read.mockResolvedValue(posted({ paid: "10" }));
  rpc.batch.mockResolvedValue([
    ["0xb5", "10", "0"],
    ["0x0", "0", "0"],
  ]);
  rpc.head.mockResolvedValue({ number: 12, hash: "0xac", time: waitsOver });
  rpc.execute.mockClear();
  expect(await run()).toBeNull();
  expect(receipts).toEqual([
    {
      chainId: "0x2",
      gameId: 7,
      closedAt: waitsOver,
      unpaid: [{ home: "9", owner: "0xa9", amount: "20", reason: CosignerWait.reason }],
    },
  ]);
  expect(rpc.execute.mock.calls).toEqual([[[close]]]);
});

it("spends none of a pass's twenty payments on the held homes ahead of them", async () => {
  const rewards = Array.from({ length: 25 }, (_, index) => reward(BigInt(index + 1), 1n, "0xa5"));
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (Number(home) <= 3) throw new CosignerWait();
    return signature;
  });
  rpc.read.mockResolvedValue(posted({ total: "25" }));
  expect(await run({}, owing(rewards))).toBeNull();
  expect(sentCalls().map((call) => call.calldata[2])).toEqual(
    Array.from({ length: 20 }, (_, index) => String(index + 4)),
  );
});

it("asks about at most twenty held homes a pass, and reaches the homes behind them on another pass", async () => {
  const rewards = Array.from({ length: 25 }, (_, index) => reward(BigInt(index + 1), 1n, "0xa5"));
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (Number(home) <= 21) throw new CosignerWait();
    return signature;
  });
  rpc.read.mockResolvedValue(posted({ total: "25" }));
  rpc.head.mockResolvedValue({ number: 10, hash: "0xaa", time: 1000 + WEEK });
  const pass = () => run({}, owing(rewards));
  expect(await pass()).toBeNull();
  expect(cosigner.payRace).toHaveBeenCalledTimes(20);
  expect(rpc.execute).not.toHaveBeenCalled();
  rpc.head.mockResolvedValue({ number: 11, hash: "0xab", time: 1060 + WEEK });
  expect(await pass()).toBeNull();
  expect(sentCalls().map((call) => call.calldata[2])).toEqual(["22", "23", "24", "25"]);
  expect(receipts).toEqual([]);
});

it("asks past the homes the co-signer refuses for good, so they never hold back the rest of a pass", async () => {
  const rewards = Array.from({ length: 25 }, (_, index) => reward(BigInt(index + 1), 1n, "0xa5"));
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (Number(home) <= 20) throw new CosignerRefusal("cosigner_wallet_differs");
    return signature;
  });
  rpc.read.mockResolvedValue(posted({ total: "25" }));
  await run({}, owing(rewards));
  expect(sentCalls().map((call) => call.calldata[2])).toEqual(["21", "22", "23", "24", "25"]);
  expect(receipts).toEqual([]);
});

it("pays the homes the co-signer signs, reports the failure, and does not close", async () => {
  cosigner.payRace.mockImplementation(async ({ home }: { home: string }) => {
    if (home === "5") throw new Error("cosigner_unavailable");
    return signature;
  });
  rpc.head.mockResolvedValue({ number: 10, hash: "0xaa", time: 1000 + WEEK });
  await expect(run()).rejects.toThrow("cosigner_unavailable");
  expect(rpc.execute.mock.calls).toEqual([[[payOf("9", "0xb9", "20")]]]);
  expect(receipts).toEqual([]);
});

it("sends nothing when the co-signer refuses the post", async () => {
  rpc.read.mockResolvedValue(season({}));
  cosigner.postRace.mockRejectedValue(new Error("cosigner_unavailable"));
  await expect(run()).rejects.toThrow("cosigner_unavailable");
  expect(rpc.execute).not.toHaveBeenCalled();
});

it("pays at most twenty homes in a pass and leaves the race open for the next", async () => {
  const rewards = Array.from({ length: 25 }, (_, index) => reward(BigInt(index + 1), 1n, "0xa5"));
  rpc.read.mockResolvedValue(posted({ total: "25" }));
  await run({}, owing(rewards));
  expect(rpc.execute).toHaveBeenCalledTimes(1);
  expect(sentCalls().map((call) => call.calldata[2])).toEqual(
    Array.from({ length: 20 }, (_, index) => String(index + 1)),
  );
  expect(receipts).toEqual([]);
});

it("sends nothing while the ledger's node is unavailable or a transaction reverted", async () => {
  rpc.head.mockRejectedValue(new Error("ledger_head_unconfirmed"));
  await expect(run()).rejects.toThrow("ledger_head_unconfirmed");
  expect(rpc.execute).not.toHaveBeenCalled();
  rpc.head.mockResolvedValue({ number: 10, hash: "0xaa", time: 2000 });
  rpc.wait.mockResolvedValue({ isReverted: () => true, revert_reason: "Race: ledger paused" });
  await expect(run()).rejects.toThrow("race_transaction_reverted");
  expect(rpc.execute).toHaveBeenCalledTimes(1);
  expect(receipts).toEqual([]);
});

it("answers a closed race with its Ethereum-accepted block, or nothing until that block holds the close", async () => {
  rpc.finalHead.mockResolvedValue({ number: 8, hash: "0x88", time: 1500 });
  rpc.read.mockImplementation(async (_call, block) => (block === 8 ? posted() : posted({ closed: "1" })));
  expect(await run()).toBeNull();
  rpc.read.mockResolvedValue(posted({ closed: "1" }));
  expect(await run()).toEqual({ block: 8, hash: "0x88" });
  expect(rpc.execute).not.toHaveBeenCalled();
});

const connection = { chainId: "0x2", rpcUrl: "http://127.0.0.1:8080", gamesAddress: "0x20", firstRelease: 1 };
const resultSnapshot = (finished: boolean) => ({
  confirmed_block: 10,
  game_id: "7",
  models: [{ model: "RaceResult", rows: finished ? [{ key: "", value: { winner: 2, ended_at: "900" } }] : [] }],
});

it("hands a finished race to the ledger side and never reads it again once its close is final", async () => {
  shard.games.mockResolvedValue({
    confirmedBlock: 10,
    games: [
      { game_id: 7, name: "frontier-7" },
      { game_id: 8, name: "frontier-8" },
    ],
  });
  shard.snapshot.mockImplementation(async (_connection, _herald, gameId) => resultSnapshot(gameId === 7));
  shard.race.mockResolvedValue(settlement.holdings);
  const finals = memoryFinalFacts();
  const settle = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ block: 8, hash: "0x88" });
  await settleFinishedRaces(connection, "http://127.0.0.1:8081", finals, settle);
  await settleFinishedRaces(connection, "http://127.0.0.1:8081", finals, settle);
  expect(settle.mock.calls).toEqual([[settlement], [settlement]]);
  expect(shard.race).toHaveBeenCalledTimes(2);
  await settleFinishedRaces(connection, "http://127.0.0.1:8081", finals, settle);
  expect(settle).toHaveBeenCalledTimes(2);
  expect(shard.race).toHaveBeenCalledTimes(2);
});

it("ends a season nobody is owed for once: the next pass neither reads its race nor asks the ledger", async () => {
  shard.games.mockResolvedValue({ confirmedBlock: 10, games: [{ game_id: 7, name: "frontier-7" }] });
  shard.snapshot.mockResolvedValue(resultSnapshot(true));
  shard.race.mockResolvedValue(nobodyOwed.holdings);
  rpc.finalHead.mockResolvedValue({ number: 8, hash: "0x88", time: 1500 });
  rpc.read.mockResolvedValue(season({ funded: "0", pool: "0" }));
  const finals = memoryFinalFacts();
  const settle = vi.fn((owed: RaceSettlement) => run({ unfundedIsFault: true }, owed));
  expect(await settleFinishedRaces(connection, "http://127.0.0.1:8081", finals, settle)).toEqual([]);
  expect(await settleFinishedRaces(connection, "http://127.0.0.1:8081", finals, settle)).toEqual([]);
  expect(settle).toHaveBeenCalledTimes(1);
  expect(shard.race).toHaveBeenCalledTimes(1);
});

it("never settles a testnet game's race: only a game named as a season pays", async () => {
  shard.games.mockResolvedValue({ confirmedBlock: 10, games: [{ game_id: 9, name: "testnet-1795521600" }] });
  shard.snapshot.mockResolvedValue(resultSnapshot(true));
  const settle = vi.fn().mockResolvedValue(null);
  expect(await settleFinishedRaces(connection, "http://127.0.0.1:8081", memoryFinalFacts(), settle)).toEqual([]);
  expect(shard.snapshot).not.toHaveBeenCalled();
  expect(settle).not.toHaveBeenCalled();
});

it("settles no race while Herald is unavailable, and one game's failure does not hold another's", async () => {
  const finals = memoryFinalFacts();
  const settle = vi.fn().mockResolvedValue(null);
  shard.games.mockRejectedValue(new Error("herald_unavailable"));
  await expect(settleFinishedRaces(connection, "http://127.0.0.1:8081", finals, settle)).rejects.toThrow(
    "herald_unavailable",
  );
  expect(settle).not.toHaveBeenCalled();
  shard.games.mockResolvedValue({
    confirmedBlock: 10,
    games: [
      { game_id: 7, name: "frontier-7" },
      { game_id: 8, name: "frontier-8" },
    ],
  });
  const error = new Error("herald_unavailable");
  shard.snapshot.mockImplementation(async (_connection, _herald, gameId) => {
    if (gameId === 7) throw error;
    return resultSnapshot(true);
  });
  shard.race.mockResolvedValue(settlement.holdings);
  expect(await settleFinishedRaces(connection, "http://127.0.0.1:8081", finals, settle)).toEqual([{ game: 7, error }]);
  expect(settle.mock.calls).toEqual([[{ ...settlement, gameId: 8 }]]);
});
