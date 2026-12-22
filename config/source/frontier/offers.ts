import type { NativeRows } from "../../../contracts/l3/world-native/schema/client.gen";

type OfferId = NativeRows["PackCredit"]["pack_id"];
type ItemKind = NativeRows["AccountItem"]["item_kind"];

type OfferMoment =
  | "always"
  | "firstPayment"
  | "cityCastle"
  | "kingdomCastle"
  | "empireCastle"
  | "firstVeilBoss"
  | "aspectBoon";

export type OfferRepeat = "always" | "season" | "account" | "boon";

export interface ShopOffer {
  readonly moment: OfferMoment;
  readonly repeat: OfferRepeat;
  readonly cents: number | null;
  readonly fragments: number;
  readonly items: readonly { readonly kind: ItemKind; readonly count: number }[];
  readonly questBoostDays: number;
  readonly archerSkin: boolean;
}

export const shopOffers = {
  Welcome: {
    moment: "always",
    repeat: "season",
    cents: 499,
    fragments: 500,
    items: [
      { kind: "StaminaRefill", count: 1 },
      { kind: "OathReroll", count: 1 },
    ],
    questBoostDays: 5,
    archerSkin: false,
  },
  Expedition: {
    moment: "always",
    repeat: "always",
    cents: 299,
    fragments: 0,
    items: [
      { kind: "StaminaRefill", count: 3 },
      { kind: "OathReroll", count: 3 },
      { kind: "FillRelics", count: 1 },
    ],
    questBoostDays: 0,
    archerSkin: false,
  },
  Refills10: {
    moment: "always",
    repeat: "always",
    cents: 799,
    fragments: 0,
    items: [{ kind: "StaminaRefill", count: 10 }],
    questBoostDays: 0,
    archerSkin: false,
  },
  Rerolls10: {
    moment: "always",
    repeat: "always",
    cents: 199,
    fragments: 0,
    items: [{ kind: "OathReroll", count: 10 }],
    questBoostDays: 0,
    archerSkin: false,
  },
  FillRelics10: {
    moment: "always",
    repeat: "always",
    cents: 499,
    fragments: 0,
    items: [{ kind: "FillRelics", count: 10 }],
    questBoostDays: 0,
    archerSkin: false,
  },
  SwordsShields5: {
    moment: "always",
    repeat: "always",
    cents: 799,
    fragments: 0,
    items: [
      { kind: "Sword", count: 5 },
      { kind: "Shield", count: 5 },
    ],
    questBoostDays: 0,
    archerSkin: false,
  },
  FirstPurchaseGift: {
    moment: "firstPayment",
    repeat: "account",
    cents: null,
    fragments: 200,
    items: [],
    questBoostDays: 0,
    archerSkin: true,
  },
  City: {
    moment: "cityCastle",
    repeat: "season",
    cents: 199,
    fragments: 100,
    items: [
      { kind: "StaminaRefill", count: 2 },
      { kind: "OathReroll", count: 4 },
    ],
    questBoostDays: 0,
    archerSkin: false,
  },
  Kingdom: {
    moment: "kingdomCastle",
    repeat: "season",
    cents: 499,
    fragments: 250,
    items: [
      { kind: "StaminaRefill", count: 5 },
      { kind: "OathReroll", count: 4 },
      { kind: "FillRelics", count: 2 },
    ],
    questBoostDays: 0,
    archerSkin: false,
  },
  Empire: {
    moment: "empireCastle",
    repeat: "season",
    cents: 999,
    fragments: 500,
    items: [
      { kind: "StaminaRefill", count: 10 },
      { kind: "OathReroll", count: 8 },
      { kind: "FillRelics", count: 4 },
    ],
    questBoostDays: 0,
    archerSkin: false,
  },
  Boss: {
    moment: "firstVeilBoss",
    repeat: "season",
    cents: 299,
    fragments: 0,
    items: [
      { kind: "StaminaRefill", count: 2 },
      { kind: "OathReroll", count: 4 },
      { kind: "FillRelics", count: 4 },
    ],
    questBoostDays: 0,
    archerSkin: false,
  },
  Boon: {
    moment: "aspectBoon",
    repeat: "boon",
    cents: 299,
    fragments: 0,
    items: [
      { kind: "StaminaRefill", count: 5 },
      { kind: "OathReroll", count: 4 },
    ],
    questBoostDays: 0,
    archerSkin: false,
  },
} as const satisfies Record<OfferId, ShopOffer>;
