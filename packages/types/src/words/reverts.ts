import { onLanguageChange } from "./language";
import { sharedWords } from "./table";

function reasons() {
  const REVERT = sharedWords.revert;

  return {
    "stale release": REVERT.staleRelease,
    "insufficient resource balance": REVERT.insufficientResources,
    "movement tile occupied": REVERT.tileOccupied,
    "Deep is settling, try again": REVERT.deepSettling,
    "The Deep is catching up, try again in a moment": REVERT.deepSettling,
    "the Deep Shadow still stands": REVERT.deepClosed,
    "no refill left today": REVERT.refillsSpent,
    "pasture limit reached": REVERT.pastureLimit,
    "this pasture is full": REVERT.pastureFull,
    "no pasture stands here": REVERT.noPasture,
    "oath already held": REVERT.oathHeld,
    "outside expedition region": REVERT.mapEdge,
    "edge of the map": REVERT.mapEdge,
    "buildings stand in a realm": REVERT.buildingPlace,
    "invalid building place": REVERT.buildingPlace,
    "no place chosen": REVERT.buildingPlace,
    "building cannot be placed": REVERT.buildingClosed,
    "building makes nothing": REVERT.buildingClosed,
    "building is at its highest level": REVERT.buildingTop,
    "no building makes this": REVERT.noMaker,
    "the castle does not open this level": REVERT.castleFirst,
    "building needs a higher realm level": REVERT.castleFirst,
    "research needs a higher realm level": REVERT.castleFirst,
    "doctrine needs a troop kind": REVERT.troopChoice,
    "only the doctrine takes a troop kind": REVERT.troopChoice,
    "army slot beyond allowance": REVERT.armyLimit,
    "cannot destroy the castle": REVERT.castleStays,
    "player has no stock": REVERT.noRealm,
    "not in the roster": REVERT.noRealm,
    "a match spends swords and shields at its end": REVERT.gearAtMatchEnd,
    "swords and shields are sold in the season's shop": REVERT.seasonShopOnly,
    "no Blitz season is open": REVERT.noBlitzSeason,
    "this is not your camp": REVERT.campNotYours,
    "skin not held for slot": REVERT.skinUnavailable,
    "invalid account": REVERT.notOneAccount,
    "daily quest already claimed": REVERT.questClaimed,
  };
}
export let CONTRACT_REASON_WORDS: Readonly<Record<string, string>> = reasons();
onLanguageChange(() => {
  CONTRACT_REASON_WORDS = reasons();
});
