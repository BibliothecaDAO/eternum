import { TransactionType } from "@bibliothecadao/provider";
import { message, sharedWords } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

/**
 * What each command reads as in the feed and its notices, in the player's words. Every command has its line: a new one
 * is a type error here until it does, so none reaches the feed as a placeholder.
 */
const TX_MESSAGES: Record<TransactionType, string> = {
  get [TransactionType.PROVISION_REALM]() {
    return message("transaction.PROVISION_REALM");
  },
  get [TransactionType.EXPLORE]() {
    return message("transaction.EXPLORE");
  },
  get [TransactionType.TRAVEL_HEX]() {
    return message("transaction.TRAVEL_HEX");
  },
  get [TransactionType.ENTER_DEPTH]() {
    return message("transaction.ENTER_DEPTH");
  },
  get [TransactionType.RESEARCH]() {
    return message("transaction.RESEARCH");
  },
  get [TransactionType.CHOOSE_OATH]() {
    return message("transaction.CHOOSE_OATH");
  },
  get [TransactionType.REROLL_OATH]() {
    return message("transaction.REROLL_OATH");
  },
  get [TransactionType.EXPLORER_CREATE]() {
    return message("transaction.EXPLORER_CREATE");
  },
  get [TransactionType.EXPLORER_ADD]() {
    return message("transaction.EXPLORER_ADD");
  },
  get [TransactionType.EXPLORER_DELETE]() {
    return message("transaction.EXPLORER_DELETE");
  },
  get [TransactionType.EXPLORER_EXPLORER_SWAP]() {
    return message("transaction.EXPLORER_EXPLORER_SWAP");
  },
  get [TransactionType.EXPLORER_GUARD_SWAP]() {
    return message("transaction.EXPLORER_GUARD_SWAP");
  },
  get [TransactionType.GUARD_EXPLORER_SWAP]() {
    return message("transaction.GUARD_EXPLORER_SWAP");
  },
  get [TransactionType.GUARD_ADD]() {
    return message("transaction.GUARD_ADD");
  },
  get [TransactionType.GUARD_DELETE]() {
    return message("transaction.GUARD_DELETE");
  },
  get [TransactionType.TROOP_TROOP_ADJACENT_TRANSFER]() {
    return message("transaction.TROOP_TROOP_ADJACENT_TRANSFER");
  },
  get [TransactionType.TROOP_STRUCTURE_ADJACENT_TRANSFER]() {
    return message("transaction.TROOP_STRUCTURE_ADJACENT_TRANSFER");
  },
  get [TransactionType.ATTACK_EXPLORER_VS_EXPLORER]() {
    return message("transaction.ATTACK_EXPLORER_VS_EXPLORER");
  },
  get [TransactionType.ATTACK_EXPLORER_VS_GUARD]() {
    return message("transaction.ATTACK_EXPLORER_VS_GUARD");
  },
  get [TransactionType.ATTACK_GUARD_VS_EXPLORER]() {
    return message("transaction.ATTACK_GUARD_VS_EXPLORER");
  },
  get [TransactionType.CREATE_BUILDING]() {
    return message("transaction.CREATE_BUILDING");
  },
  get [TransactionType.PLACE_BUILDINGS]() {
    return message("transaction.CREATE_BUILDING");
  },
  get [TransactionType.RAISE_BUILDING]() {
    return message("transaction.RAISE_BUILDING");
  },
  get [TransactionType.SETTLE_CAMP]() {
    return message("transaction.SETTLE_CAMP");
  },
  get [TransactionType.COUNT_POINTS]() {
    return message("transaction.COUNT_POINTS");
  },
  get [TransactionType.DESTROY_BUILDING]() {
    return message("transaction.DESTROY_BUILDING");
  },
  get [TransactionType.LEVEL_UP]() {
    return message("transaction.LEVEL_UP");
  },
  get [TransactionType.SEND]() {
    return message("story.formatters.ResourceTransferStory.title.4");
  },
  get [TransactionType.ARRIVALS_OFFLOAD]() {
    return message("transaction.ARRIVALS_OFFLOAD");
  },
  get [TransactionType.BURN_RESOURCE_FOR_RESOURCE_PRODUCTION]() {
    return message("transaction.BURN_RESOURCE_FOR_RESOURCE_PRODUCTION");
  },
  get [TransactionType.SET_ACCOUNT_SKIN]() {
    return words.cosmetics.equipped;
  },
  get [TransactionType.HOUSE_PET]() {
    return message("transaction.HOUSE_PET");
  },
  get [TransactionType.SETTLE]() {
    return message("transaction.PROVISION_REALM");
  },
  get [TransactionType.INTERACT_SITE]() {
    return message("transaction.INTERACT_SITE");
  },
  get [TransactionType.CLAIM_DAILY_QUEST]() {
    return message("transaction.CLAIM_DAILY_QUEST");
  },
  get [TransactionType.ENTER_MATCH]() {
    return message("transaction.ENTER_MATCH");
  },
  get [TransactionType.APPLY_RELIC]() {
    return message("transaction.APPLY_RELIC");
  },
  get [TransactionType.BUY_ITEM]() {
    return message("transaction.BUY_ITEM");
  },
  get [TransactionType.USE_ITEM]() {
    return message("transaction.USE_ITEM");
  },
  get [TransactionType.BUY_GIFT_SEAL]() {
    return message("transaction.giftSeal", { one: sharedWords.ancientSeal.one });
  },
  get [TransactionType.BUY_SEAL]() {
    return message("transaction.seal", { one: sharedWords.ancientSeal.one });
  },
};

export const getTxMessage = (type: TransactionType): string => TX_MESSAGES[type];
