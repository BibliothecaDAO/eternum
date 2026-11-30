/**
 * GameLedger's structs as the views return them (infra-pr/ledger-interface.txt): felt arrays in the interface's field
 * order; u256 is low then high, bool is 0 or 1. The one decoder of each struct, for the client and the services.
 */

/**
 * A wallet's registration in a slot. `refundable` once the slot's close leaves it unseated; `gameId` the game that
 * consumed it (0 until one did); `paid` the cash it paid, 0 once refunded.
 */
export interface Registration {
  registered: boolean;
  sword: boolean;
  shield: boolean;
  swordCredit: boolean;
  shieldCredit: boolean;
  paid: bigint;
  refundable: boolean;
  gameId: number;
  registeredAt: number;
}

/** A registration slot on the ledger: uncapped; its pool is the money not yet allocated to a game or refunded. */
export interface LedgerSlot {
  /** False until the launcher opens the slot on the ledger; every other field is then zero. */
  exists: boolean;
  seasonId: number;
  presetId: number;
  /** Registration closes at this Unix second, exclusive. */
  close: number;
  end: number;
  pool: string;
  registeredCount: number;
  cancelled: boolean;
}

/** Slot: season_id, exists, preset_id, close, end, pool (2), registered_count, cancelled. */
export const decodeLedgerSlot = (fields: readonly string[]): LedgerSlot => {
  if (fields.length !== 9) throw new Error("invalid_ledger_slot");
  return {
    exists: ledgerBool(fields[1]!),
    seasonId: ledgerInteger(fields[0]!),
    presetId: ledgerInteger(fields[2]!),
    close: ledgerInteger(fields[3]!),
    end: ledgerInteger(fields[4]!),
    pool: ledgerU256(fields[5]!, fields[6]!),
    registeredCount: ledgerInteger(fields[7]!),
    cancelled: ledgerBool(fields[8]!),
  };
};

export const ledgerInteger = (value: string): number => {
  const n = Number(unsigned(value));
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("invalid_ledger_integer");
  return n;
};
export const ledgerBool = (value: string): boolean => {
  if (![0n, 1n].includes(unsigned(value))) throw new Error("invalid_ledger_bool");
  return unsigned(value) === 1n;
};
export const ledgerU256 = (low: string, high: string): string => {
  const a = unsigned(low),
    b = unsigned(high);
  if (a < 0n || b < 0n || a >= 2n ** 128n || b >= 2n ** 128n) throw new Error("invalid_u256_limb");
  return String(a + (b << 128n));
};
/**
 * Registration: registered, sword, shield, sword_credit, shield_credit, paid (2), refundable, game_id, registered_at. It keeps
 * registered=true after a refund, which clears paid and the spent credits.
 */
export const decodeRegistration = (fields: readonly string[]): Registration => {
  if (fields.length !== 10) throw new Error("invalid_ledger_registration");
  return {
    registered: ledgerBool(fields[0]!),
    sword: ledgerBool(fields[1]!),
    shield: ledgerBool(fields[2]!),
    swordCredit: ledgerBool(fields[3]!),
    shieldCredit: ledgerBool(fields[4]!),
    paid: BigInt(ledgerU256(fields[5]!, fields[6]!)),
    refundable: ledgerBool(fields[7]!),
    gameId: ledgerInteger(fields[8]!),
    registeredAt: ledgerInteger(fields[9]!),
  };
};

/** WithdrawalPayment includes the report timestamp; only an all-zero row has no report. */
export const decodeWithdrawalPayment = (fields: readonly string[]) => {
  if (fields.length !== 8) throw new Error("invalid_payment_record");
  const reportedAt = ledgerInteger(fields[7]!);
  const prizeRank = ledgerInteger(fields[5]!);
  const prizeCount = ledgerInteger(fields[6]!);
  if ((prizeRank === 0) !== (prizeCount === 0) || prizeRank > prizeCount || prizeCount > 100)
    throw new Error("invalid_payment_report");
  const paid = ledgerBool(fields[0]!);
  const seasonId = ledgerInteger(fields[1]!);
  const wallet = unsigned(fields[2]!);
  const amount = ledgerU256(fields[3]!, fields[4]!);
  if (amount === "0" && !paid && seasonId === 0 && wallet === 0n && prizeRank === 0 && reportedAt === 0) return null;
  if (amount === "0" || (paid && wallet === 0n)) throw new Error("invalid_payment_report");
  return { paid, seasonId, wallet: fields[2]!, amount, prizeRank, prizeCount, reportedAt };
};

/**
 * Chest: exists, season_id, band, requested, finished, requester, request_block. A mystery chest carries only its season
 * and rank band (0 best .. 4); its holder's open request burns it and fixes a future block, and the draw is finished
 * from that block's hash once Starknet serves it (`CHEST_DRAW_BLOCKS`), by anyone, delivering to the requester.
 */
export const decodeChest = (fields: readonly string[]) => {
  if (fields.length !== 7 || !ledgerBool(fields[0]!)) throw new Error("invalid_chest");
  return {
    seasonId: ledgerInteger(fields[1]!),
    band: ledgerInteger(fields[2]!),
    requested: ledgerBool(fields[3]!),
    finished: ledgerBool(fields[4]!),
    requester: fields[5]!,
    requestBlock: ledgerInteger(fields[6]!),
  };
};

/**
 * Blocks from a chest's request until its draw can be finished: the draw reads the hash of the block after the request,
 * and Starknet serves a block's hash only from ten blocks later (the protocol's STORED_BLOCK_HASH_BUFFER), the bound the
 * ledger's open_finish asserts.
 */
export const CHEST_DRAW_BLOCKS = 11;

/** Blocks left before a requested chest's draw can be finished at `head`; 0 once open_finish may be sent. */
export const chestDrawBlocksLeft = (requestBlock: number, head: number): number =>
  Math.max(0, requestBlock + CHEST_DRAW_BLOCKS - head);

/** get_season_winner returns the wallet and its allocated u256 share. */
export const decodeSeasonWinner = (fields: readonly string[]) => {
  if (fields.length !== 3 || unsigned(fields[0]!) === 0n) throw new Error("invalid_season_winner");
  return { wallet: fields[0]!, share: BigInt(ledgerU256(fields[1]!, fields[2]!)) };
};

export const decodeBlitzSeason = (fields: readonly string[]) => {
  if (fields.length !== 16 || !ledgerBool(fields[10]!)) throw new Error("invalid_ledger_season");
  return {
    participantCount: ledgerInteger(fields[2]!),
    topCount: ledgerInteger(fields[3]!),
    posted: ledgerBool(fields[4]!),
    challenged: ledgerBool(fields[5]!),
    reviewUntil: ledgerInteger(fields[6]!),
    settlementStarted: ledgerBool(fields[7]!),
    presetId: ledgerInteger(fields[11]!),
    start: ledgerInteger(fields[12]!),
    end: ledgerInteger(fields[13]!),
    pool: ledgerU256(fields[14]!, fields[15]!),
  };
};
/** One confirmed header format for immutable reads; no pending head can become a cache anchor. */
export const readConfirmedLedgerHead = async (
  provider: { getBlock(number: number | "latest" | "l1_accepted"): Promise<unknown> },
  number: number | "latest" | "l1_accepted" = "latest",
) => {
  const block = await provider.getBlock(number);
  if (
    !block ||
    typeof block !== "object" ||
    !("block_number" in block) ||
    typeof block.block_number !== "number" ||
    !("block_hash" in block) ||
    !("status" in block) ||
    typeof block.status !== "string" ||
    !["ACCEPTED_ON_L2", "ACCEPTED_ON_L1"].includes(block.status ?? "") ||
    !Number.isSafeInteger(block.block_number) ||
    block.block_number < 0 ||
    (typeof number === "number" && block.block_number !== number) ||
    (number === "l1_accepted" && block.status !== "ACCEPTED_ON_L1") ||
    !("timestamp" in block) ||
    typeof block.timestamp !== "number" ||
    !Number.isSafeInteger(block.timestamp) ||
    block.timestamp < 0 ||
    typeof block.block_hash !== "string" ||
    !/^0x[0-9a-f]+$/i.test(block.block_hash)
  )
    throw new Error("ledger_head_unconfirmed");
  return { number: block.block_number, hash: block.block_hash, time: block.timestamp };
};

/** The newest block Ethereum has accepted. A fact read there cannot be rewritten, so only such a read may be kept as final. */
export const readFinalLedgerHead = (provider: Parameters<typeof readConfirmedLedgerHead>[0]) =>
  readConfirmedLedgerHead(provider, "l1_accepted");

/** Published FrontierSeason backing and clock, shared by discovery and batched payments. */
export const decodeFrontierSeason = (fields: readonly string[]) => {
  if (fields.length !== 14 || !ledgerBool(fields[0]!)) throw new Error("invalid_frontier_season");
  const prizePool = ledgerU256(fields[10]!, fields[11]!);
  const prizePaid = ledgerU256(fields[12]!, fields[13]!);
  return {
    prizePool,
    prizePaid,
    start: ledgerInteger(fields[1]!),
    end: ledgerInteger(fields[2]!),
    pool: ledgerU256(fields[3]!, fields[4]!),
    paid: ledgerU256(fields[5]!, fields[6]!),
    closed: ledgerBool(fields[7]!),
    presetId: ledgerInteger(fields[8]!),
    seed: fields[9]!,
  };
};
export const decodeRaceSeason = (fields: readonly string[]) => {
  if (fields.length !== 10) throw new Error("invalid_race_season");
  return {
    funded: ledgerBool(fields[0]!),
    pool: BigInt(ledgerU256(fields[1]!, fields[2]!)),
    posted: ledgerBool(fields[3]!),
    postedAt: ledgerInteger(fields[4]!),
    total: BigInt(ledgerU256(fields[5]!, fields[6]!)),
    paid: BigInt(ledgerU256(fields[7]!, fields[8]!)),
    closed: ledgerBool(fields[9]!),
  };
};
export const RACE_CLAIM_WINDOW_SECONDS = 604_800;
export const decodeRaceReward = (fields: readonly string[]) => {
  if (fields.length !== 3) throw new Error("invalid_race_reward");
  const amount = BigInt(ledgerU256(fields[1]!, fields[2]!));
  return amount === 0n ? null : { wallet: fields[0]!, amount };
};
/**
 * Preset: entry_fee (2), protocol_cut_bps, chest_lords_bps, paid_fraction_bps, decay_bps, sword_price (2),
 * shield_price (2), mmr (6), day_unit, claim_window, frontier_top_n, frontier_chest_bps.
 */
export const LEDGER_PRESET_FIELD_COUNT = 20;

export const decodeLedgerPreset = (fields: readonly string[]) => {
  if (fields.length !== LEDGER_PRESET_FIELD_COUNT) throw new Error("invalid_ledger_preset");
  return {
    entryFee: ledgerU256(fields[0]!, fields[1]!),
    protocolCut: ledgerInteger(fields[2]!),
    chestLords: ledgerInteger(fields[3]!),
    paidFraction: ledgerInteger(fields[4]!),
    decay: ledgerInteger(fields[5]!),
    swordPrice: ledgerU256(fields[6]!, fields[7]!),
    shieldPrice: ledgerU256(fields[8]!, fields[9]!),
    /** Whether the preset's games are rated: mmr.enabled, the first of the six rating fields. */
    rated: ledgerBool(fields[10]!),
    dayUnit: ledgerInteger(fields[16]!),
    claimWindow: ledgerInteger(fields[17]!),
    frontierTopN: ledgerInteger(fields[18]!),
    frontierChestBps: ledgerInteger(fields[19]!),
  };
};

const unsigned = (value: string) => {
  if (!/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(value)) throw new Error("invalid_ledger_felt");
  return BigInt(value);
};
