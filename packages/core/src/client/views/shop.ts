import { FRAGMENT_CENTS, RealmLevels, SEAL_PRICE_CENTS } from "@bibliothecadao/types";
import { nativeFragmentConstants, nativeOffers } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeFactModels, type NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { dayOf } from "../../utils/days";
import type { NativeFactStore } from "../native-fact-store";
import { readBoonDay } from "./boons";
import { seasonCalendar } from "./season-calendar";

export type ShopItemKind = NativeRows["AccountItem"]["item_kind"];
type OfferId = keyof typeof nativeOffers;
export type ShopPackId = {
  [Id in OfferId]: (typeof nativeOffers)[Id]["moment"] extends "always" ? Id : never;
}[OfferId];
export type PackForSale = {
  [Id in OfferId]: (typeof nativeOffers)[Id]["moment"] extends "firstPayment" ? never : Id;
}[OfferId];
type BoonPackId = {
  [Id in PackForSale]: (typeof nativeOffers)[Id]["repeat"] extends "boon" ? Id : never;
}[PackForSale];
export type PackClaim = Exclude<PackForSale, BoonPackId> | `${BoonPackId}:${number}`;

export const SHOP_ITEM_KINDS = nativeFactModels.AccountItem.fields.item_kind.enum as readonly ShopItemKind[];
const isOfferId = (id: string): id is OfferId => Object.hasOwn(nativeOffers, id);
export const isShopPackId = (id: unknown): id is ShopPackId =>
  typeof id === "string" && isOfferId(id) && nativeOffers[id].moment === "always";
export const isPackForSale = (id: unknown): id is PackForSale =>
  typeof id === "string" && isOfferId(id) && nativeOffers[id].moment !== "firstPayment";
const isBoonPack = (packId: PackForSale): packId is BoonPackId => nativeOffers[packId].repeat === "boon";
export const SHOP_PACK_IDS: readonly ShopPackId[] = Object.keys(nativeOffers).filter(isShopPackId);

const isSeasonItem = (kind: ShopItemKind): boolean =>
  ((nativeFragmentConstants.SEASON_ITEM_MASK >> SHOP_ITEM_KINDS.indexOf(kind)) & 1) === 1;

export const shopItemKindsFor = (season: number | null, gameId: number | null): readonly ShopItemKind[] =>
  SHOP_ITEM_KINDS.filter((kind) => !isSeasonItem(kind) || (season !== null && season === gameId));

export { SEAL_PRICE_CENTS };

export const SHOP_ITEM_PRICE = {
  StaminaRefill: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
  OathReroll: nativeFragmentConstants.ITEM_PRICE_OATH_REROLL,
  FillRelics: nativeFragmentConstants.ITEM_PRICE_FILL_RELICS,
  Sword: nativeFragmentConstants.ITEM_PRICE_SWORD,
  Shield: nativeFragmentConstants.ITEM_PRICE_SHIELD,
} as const satisfies Record<ShopItemKind, number>;

interface ShopPack {
  readonly repeat: (typeof nativeOffers)[OfferId]["repeat"];
  readonly cents: number;
  readonly fragments: number;
  readonly questBoostDays: number;
  readonly items: readonly { readonly kind: ShopItemKind; readonly count: number }[];
}

export const SHOP_PACKS: Readonly<Record<PackForSale, ShopPack>> = nativeOffers;

export const directShopTargetCents = (
  target: { readonly kind: "seal" } | { readonly kind: "pack"; readonly packId: PackForSale },
): number => (target.kind === "seal" ? SEAL_PRICE_CENTS : SHOP_PACKS[target.packId].cents);

export const isOnceOnlyShopPack = (packId: PackForSale): boolean => SHOP_PACKS[packId].repeat !== "always";

export const ONCE_ONLY_SHOP_PACKS: readonly ShopPackId[] = SHOP_PACK_IDS.filter(isOnceOnlyShopPack);

export const SEASON_CLAIMED_PACKS = Object.keys(nativeOffers)
  .filter(isPackForSale)
  .filter((packId): packId is Exclude<PackForSale, BoonPackId> => nativeOffers[packId].repeat === "season");

export const boonPackClaim = (packId: BoonPackId, day: number): PackClaim => `${packId}:${day}`;

export const readPackClaim = (claim: unknown): { packId: PackForSale; boonDay?: number } | null => {
  const [packId, day, ...rest] = typeof claim === "string" ? claim.split(":") : [];
  if (!isPackForSale(packId) || rest.length > 0) return null;
  if (!isBoonPack(packId)) return day === undefined ? { packId } : null;
  return day !== undefined && /^\d+$/.test(day) ? { packId, boonDay: Number(day) } : null;
};

export interface ShopStanding {
  readonly castleLevel: RealmLevels | null;
  readonly veilBossBeaten: boolean;
  readonly boonDay: number | null;
}

export const BOON_PACK_MODELS = ["SliceRules", "GameRegistry", "HomeAspect", "BoonDay"] as const;

export const readBoonPackDay = (
  store: NativeFactStore,
  gameId: number,
  home: bigint,
  timestamp: number,
): number | null => {
  const today = dayOf(seasonCalendar(store, gameId), timestamp);
  if (!today) return null;
  const { aspect } = store.require("HomeAspect", { game_id: gameId, home });
  const read = readBoonDay(store, gameId, aspect, today.index);
  if (!read.known) throw new Error(read.unknown);
  return read.known.day.boon === null ? null : today.index;
};

type SaleMoment = (typeof nativeOffers)[PackForSale]["moment"];
const hasCastle = ({ castleLevel }: ShopStanding, level: RealmLevels) => castleLevel !== null && castleLevel >= level;
const IS_REACHED: Record<SaleMoment, (standing: ShopStanding) => boolean> = {
  always: () => true,
  cityCastle: (standing) => hasCastle(standing, RealmLevels.City),
  kingdomCastle: (standing) => hasCastle(standing, RealmLevels.Kingdom),
  empireCastle: (standing) => hasCastle(standing, RealmLevels.Empire),
  firstVeilBoss: ({ veilBossBeaten }) => veilBossBeaten,
  aspectBoon: ({ boonDay }) => boonDay !== null,
};

const claimToday = (packId: PackForSale, { boonDay }: ShopStanding): PackClaim | null => {
  if (!isBoonPack(packId)) return packId;
  return boonDay === null ? null : boonPackClaim(packId, boonDay);
};

type ShopOfferState = { readonly state: "closed" | "taken" } | { readonly state: "open"; readonly claim: PackClaim };

export const shopOfferState = (
  packId: PackForSale,
  standing: ShopStanding,
  claimed: ReadonlySet<PackClaim>,
): ShopOfferState => {
  const claim = claimToday(packId, standing);
  if (claim === null || !IS_REACHED[nativeOffers[packId].moment](standing)) return { state: "closed" };
  return isOnceOnlyShopPack(packId) && claimed.has(claim) ? { state: "taken" } : { state: "open", claim };
};

export const REPEATABLE_SHOP_PACKS: readonly Exclude<ShopPackId, "Welcome">[] = SHOP_PACK_IDS.filter(
  (packId): packId is Exclude<ShopPackId, "Welcome"> => !isOnceOnlyShopPack(packId),
);

const needsSeason = (packId: ShopPackId): boolean => SHOP_PACKS[packId].items.some(({ kind }) => isSeasonItem(kind));

export const shopPacksOffered = (season: number | null): readonly Exclude<ShopPackId, "Welcome">[] =>
  REPEATABLE_SHOP_PACKS.filter((packId) => season !== null || !needsSeason(packId));

export const packRetailCents = (packId: ShopPackId): number => {
  const content = SHOP_PACKS[packId];
  const items = content.items.reduce((sum, { kind, count }) => sum + SHOP_ITEM_PRICE[kind] * count, 0);
  return (
    (content.fragments + items + nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS * content.questBoostDays) *
    FRAGMENT_CENTS
  );
};

export const packSavingsPercent = (packId: ShopPackId): number | null => {
  const retail = packRetailCents(packId);
  const price = SHOP_PACKS[packId].cents;
  if (retail <= price || retail === 0) return null;
  return Math.round(((retail - price) / retail) * 100);
};

export const BEST_VALUE_PACK: ShopPackId = shopPacksOffered(null).reduce((best, packId) =>
  (packSavingsPercent(packId) ?? 0) > (packSavingsPercent(best) ?? 0) ? packId : best,
);
