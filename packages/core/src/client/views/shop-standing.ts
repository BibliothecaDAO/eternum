import { StructureType } from "@bibliothecadao/types";
import type { NativeFactStore } from "../native-fact-store";
import { readBoonPackDay } from "./boon-pack";
import { boonPackClaim, SEASON_CLAIMED_PACKS, type PackClaim, type ShopStanding } from "./shop";

export const realmStandingIn = (
  facts: NativeFactStore,
  gameId: number,
  account: bigint,
  now: number,
): Pick<ShopStanding, "castleLevel" | "boonDay"> => {
  const realms = [...facts.inGame("Structure", gameId)].filter(
    ({ owner, base }) => owner === account && base.category === StructureType.Realm,
  );
  const boonDays = realms.map(({ entity_id }) => readBoonPackDay(facts, gameId, entity_id, now));
  return {
    castleLevel: realms.length > 0 ? Math.max(...realms.map(({ base }) => base.level)) : null,
    boonDay: boonDays.find((day) => day !== null) ?? null,
  };
};

export const isFirstPurchaseGiftReceived = (facts: NativeFactStore, account: bigint): boolean =>
  facts.get("AccountPackClaimed", { account, pack_id: "FirstPurchaseGift" })?.claimed === true;

export const packClaimsIn = (facts: NativeFactStore, gameId: number, account: bigint): ReadonlySet<PackClaim> => {
  const ofSeason = SEASON_CLAIMED_PACKS.filter(
    (packId) => facts.get("PackClaimed", { game_id: gameId, account, pack_id: packId })?.claimed === true,
  );
  const ofBoons = [...facts.inGame("BoonPackClaimed", gameId)]
    .filter((row) => row.claimed && row.account === account && row.pack_id === "Boon")
    .map(({ day }) => boonPackClaim("Boon", Number(day)));
  return new Set([...ofSeason, ...ofBoons]);
};
