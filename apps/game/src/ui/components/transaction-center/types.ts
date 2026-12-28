import { TransactionType } from "@bibliothecadao/provider";
import { sharedWords } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

/**
 * What each command reads as in the feed and its notices, in the player's words. Every command has its line: a new one
 * is a type error here until it does, so none reaches the feed as a placeholder.
 */
const TX_MESSAGES: Record<TransactionType, string> = {
  [TransactionType.PROVISION_REALM]: "Realm created",
  [TransactionType.EXPLORE]: "Scouts sent to explore new lands",
  [TransactionType.TRAVEL_HEX]: "Army on the move",
  [TransactionType.ENTER_DEPTH]: "Army went deeper",
  [TransactionType.RESEARCH]: "Research started",
  [TransactionType.CHOOSE_OATH]: "Oath choice recorded",
  [TransactionType.REROLL_OATH]: "Oath rerolled",
  [TransactionType.EXPLORER_CREATE]: "Army raised",
  [TransactionType.EXPLORER_ADD]: "Army reinforced",
  [TransactionType.EXPLORER_DELETE]: "Army deleted",
  [TransactionType.EXPLORER_EXPLORER_SWAP]: "Troops moved between armies",
  [TransactionType.EXPLORER_GUARD_SWAP]: "Troops moved into the guard",
  [TransactionType.GUARD_EXPLORER_SWAP]: "Troops moved out of the guard",
  [TransactionType.GUARD_ADD]: "Guard reinforced",
  [TransactionType.GUARD_DELETE]: "Guard removed",
  [TransactionType.TROOP_TROOP_ADJACENT_TRANSFER]: "Resources or relics passed between armies",
  [TransactionType.TROOP_STRUCTURE_ADJACENT_TRANSFER]: "Resources or relics, army to structure",
  [TransactionType.ATTACK_EXPLORER_VS_EXPLORER]: "Army attacked an army",
  [TransactionType.ATTACK_EXPLORER_VS_GUARD]: "Army attacked a structure",
  [TransactionType.ATTACK_GUARD_VS_EXPLORER]: "Guard attacked an army",
  [TransactionType.CREATE_BUILDING]: "Building built",
  [TransactionType.PLACE_BUILDINGS]: "Building built",
  [TransactionType.RAISE_BUILDING]: "Building raised",
  [TransactionType.SETTLE_CAMP]: "Camp settled as a realm",
  [TransactionType.COUNT_POINTS]: "Points counted",
  [TransactionType.DESTROY_BUILDING]: "Building deleted",
  [TransactionType.LEVEL_UP]: "Realm upgraded",
  [TransactionType.SEND]: "Resources sent",
  [TransactionType.ARRIVALS_OFFLOAD]: "Arrivals unloaded",
  [TransactionType.BURN_RESOURCE_FOR_RESOURCE_PRODUCTION]: "Resources turned into production",
  [TransactionType.SET_REALM_SKIN]: words.cosmetics.equipped,
  [TransactionType.HOUSE_PET]: "Pet moved",
  [TransactionType.CATCH_FISH]: "Fish caught",
  [TransactionType.KEEP_FISH]: "Fish kept",
  [TransactionType.SETTLE]: "Realm created",
  [TransactionType.INTERACT_SITE]: "Site visited",
  [TransactionType.CLAIM_DAILY_QUEST]: "Quest reward collected",
  [TransactionType.ENTER_MATCH]: "Entered the match",
  [TransactionType.APPLY_RELIC]: "Relic used",
  [TransactionType.BUY_ITEM]: "Item bought",
  [TransactionType.USE_ITEM]: "Item used",
  [TransactionType.BUY_GIFT_SEAL]: `Gift ${sharedWords.ancientSeal.one} bought`,
  [TransactionType.BUY_SEAL]: `${sharedWords.ancientSeal.one} bought`,
};

export const getTxMessage = (type: TransactionType): string => TX_MESSAGES[type];
