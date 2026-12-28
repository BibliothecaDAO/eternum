export type TransactionFailureStage = "submit" | "confirmation" | "revert" | "background_confirmation";

/** not_sent: this submission was explicitly refused at admission; an unknown hash never establishes this. */
export type TransactionSubmitFailureKind = "provider_connection_destroyed" | "submit_failed" | "not_sent";

export type TransactionProviderState = "ready" | "destroyed" | "unavailable" | "unknown";

export type TransactionRetrySafety = "safe_after_reconnect" | "unsafe_until_wallet_checked" | "unknown";

export interface TransactionLifecycleMeta {
  type?: TransactionType;
  transactionHash?: string;
  signerAddress?: string;
  transactionCount?: number;
  entrypoints?: string[];
  contractAddresses?: string[];
}

export interface TransactionFailedPayload extends TransactionLifecycleMeta {
  message: string;
  stage: TransactionFailureStage;
  failureKind?: TransactionSubmitFailureKind;
  providerState?: TransactionProviderState;
  hasTxHash?: boolean;
  retrySafety?: TransactionRetrySafety;
  /** The original error, untouched. */
  error?: unknown;
  /** Raw revert reason from the receipt, verbatim, when the transaction reverted on-chain. */
  revertReason?: string;
}

interface TransactionStreamStatus {
  block: number | null;
  hash: string;
  revertReason?: string;
  status: string;
}

export type TransactionStreamWaiter = (
  transactionHash: string,
  inBlock?: Promise<void>,
  startedAt?: number,
) => Promise<TransactionStreamStatus>;

export enum TransactionType {
  PROVISION_REALM = "provision_realm",
  // Exploration & Movement
  EXPLORE = "explore",
  TRAVEL_HEX = "travel_hex",
  ENTER_DEPTH = "enter_depth",
  RESEARCH = "research",
  CHOOSE_OATH = "choose_oath",
  BUY_ITEM = "buy_item",
  USE_ITEM = "use_item",
  BUY_SEAL = "buy_seal",
  BUY_GIFT_SEAL = "buy_gift_seal",
  REROLL_OATH = "reroll_oath",
  EXPLORER_CREATE = "explorer_create",
  EXPLORER_ADD = "explorer_add",
  EXPLORER_DELETE = "explorer_delete",
  EXPLORER_EXPLORER_SWAP = "explorer_explorer_swap",
  EXPLORER_GUARD_SWAP = "explorer_guard_swap",
  GUARD_EXPLORER_SWAP = "guard_explorer_swap",

  // Guards
  GUARD_ADD = "guard_add",
  GUARD_DELETE = "guard_delete",

  // Troops & Transfers
  TROOP_TROOP_ADJACENT_TRANSFER = "troop_troop_adjacent_transfer",
  TROOP_STRUCTURE_ADJACENT_TRANSFER = "troop_structure_adjacent_transfer",

  // Combat
  ATTACK_EXPLORER_VS_EXPLORER = "attack_explorer_vs_explorer",
  ATTACK_EXPLORER_VS_GUARD = "attack_explorer_vs_guard",
  ATTACK_GUARD_VS_EXPLORER = "attack_guard_vs_explorer",

  // Legacy Army (kept for compatibility)

  // Buildings
  CREATE_BUILDING = "create_building",
  PLACE_BUILDINGS = "place_buildings",
  RAISE_BUILDING = "raise_building",
  SETTLE_CAMP = "settle_camp",
  COUNT_POINTS = "count_points",
  DESTROY_BUILDING = "destroy_building",
  LEVEL_UP = "level_up",

  // Resources & Production
  SEND = "send",
  ARRIVALS_OFFLOAD = "arrivals_offload",
  BURN_RESOURCE_FOR_RESOURCE_PRODUCTION = "burn_resource_for_resource_production",

  // Structures & Ownership
  SET_REALM_SKIN = "set_realm_skin",
  HOUSE_PET = "house_pet",
  CATCH_FISH = "catch_fish",
  KEEP_FISH = "keep_fish",

  // Realms & Settlement
  SETTLE = "settle",
  CLAIM_DAILY_QUEST = "claim_daily_quest",

  // Blitz
  ENTER_MATCH = "enter_match",

  // Chests & Relics
  INTERACT_SITE = "interact_site",
  APPLY_RELIC = "apply_relic",

  // Legacy (kept for compatibility)
}
