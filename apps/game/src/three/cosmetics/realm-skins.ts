import {
  DRAWN_REALM_SKINS,
  holdsRealmSkin,
  REALM_SKIN_FAMILIES,
  wornRealmSkinFamily,
  type DrawnRealmSkin,
} from "@bibliothecadao/eternum";
import { type AspectId, aspectName, aspects, RealmLevels } from "@bibliothecadao/types";
import { homeIcon, seasonOnePainting, wonderPainting, type HomePaintingKind } from "@/ui/design-system/home-icons";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

type RealmSkinFamily = keyof typeof words.cosmetics.families;

interface RealmSkin {
  readonly id: string;
  readonly family: RealmSkinFamily;
  readonly code: DrawnRealmSkin;
  readonly name: string;
  readonly aspect?: AspectId;
  readonly paintings: HomePaintingKind;
}

export interface WardrobeSkinFamily {
  readonly code: DrawnRealmSkin;
  readonly id: string;
  readonly name: string;
  readonly aspectMatched: boolean;
  readonly subtitle: string;
  readonly order: number;
}

export interface RealmSkinFacts {
  readonly sealHeld: boolean;
  readonly aspect: AspectId | null;
  readonly hasWonder: boolean;
  readonly equipped: number;
  readonly devconHeld?: boolean;
  readonly goldenDevconHeld?: boolean;
  readonly starknetHeld?: boolean;
  readonly devUnlocked?: boolean;
}

export type RealmSkinStanding = "owned" | "pass" | "event" | "wallet" | "wonder";

export const REALM_RANKS = Object.values(RealmLevels).filter((rank): rank is RealmLevels => typeof rank === "number");

export const DEFAULT_PREVIEW_ASPECT: AspectId = aspects[0].id;
const slugOf = (aspect: AspectId) => aspectName(aspect).toLowerCase();

const BASE_REALM_SKIN: RealmSkin = {
  id: "base",
  family: "base",
  code: REALM_SKIN_FAMILIES.BASE_REALM_SKIN,
  name: words.cosmetics.courtyardKeep,
  paintings: "realm",
};

export const REALM_SKINS: readonly RealmSkin[] = [
  ...aspects.map(
    ({ id }): RealmSkin => ({
      id: `wonder-${slugOf(id)}`,
      family: "wonder",
      code: REALM_SKIN_FAMILIES.WONDER_REALM_SKIN,
      name: aspectName(id),
      aspect: id,
      paintings: wonderPainting(id),
    }),
  ),
  ...aspects.map(
    ({ id }): RealmSkin => ({
      id: `season-1-${slugOf(id)}`,
      family: "season-1",
      code: REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN,
      name: aspectName(id),
      aspect: id,
      paintings: seasonOnePainting(id),
    }),
  ),
  {
    id: "devcon",
    family: "devcon",
    code: REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN,
    name: words.cosmetics.devcon,
    paintings: "devcon",
  },
  {
    id: "devcon-golden",
    family: "devcon",
    code: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN,
    name: words.cosmetics.goldenDevcon,
    paintings: "devcon-golden",
  },
  {
    id: "starknet",
    family: "starknet",
    code: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN,
    name: words.cosmetics.starknetBunker,
    paintings: "starknet",
  },
  BASE_REALM_SKIN,
];

const WARDROBE_FAMILY_BY_CODE = {
  [REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN]: {
    code: REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN,
    id: "season-1",
    name: words.cosmetics.families["season-1"],
    aspectMatched: true,
    subtitle: words.cosmetics.matchesYourAspect,
    order: 0,
  },
  [REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN]: {
    code: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN,
    id: "devcon-golden",
    name: words.cosmetics.goldenDevcon,
    aspectMatched: false,
    subtitle: words.cosmetics.anyRealm,
    order: 1,
  },
  [REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN]: {
    code: REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN,
    id: "devcon",
    name: words.cosmetics.devcon,
    aspectMatched: false,
    subtitle: words.cosmetics.anyRealm,
    order: 2,
  },
  [REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN]: {
    code: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN,
    id: "starknet",
    name: words.cosmetics.starknetBunker,
    aspectMatched: false,
    subtitle: words.cosmetics.anyRealm,
    order: 3,
  },
  [REALM_SKIN_FAMILIES.BASE_REALM_SKIN]: {
    code: REALM_SKIN_FAMILIES.BASE_REALM_SKIN,
    id: "base",
    name: words.cosmetics.families.base,
    aspectMatched: false,
    subtitle: words.cosmetics.classicLook,
    order: 4,
  },
  [REALM_SKIN_FAMILIES.WONDER_REALM_SKIN]: {
    code: REALM_SKIN_FAMILIES.WONDER_REALM_SKIN,
    id: "wonder",
    name: words.cosmetics.families.wonder,
    aspectMatched: true,
    subtitle: words.cosmetics.wonderOnly,
    order: 5,
  },
} as const satisfies Record<DrawnRealmSkin, WardrobeSkinFamily>;

export const BASE_WARDROBE_FAMILY: WardrobeSkinFamily = WARDROBE_FAMILY_BY_CODE[REALM_SKIN_FAMILIES.BASE_REALM_SKIN];

export const WARDROBE_SKIN_FAMILIES: readonly WardrobeSkinFamily[] = DRAWN_REALM_SKINS.map(
  (code) => WARDROBE_FAMILY_BY_CODE[code],
).sort((left, right) => left.order - right.order);

const isSkinWearableOnRealm = (skin: RealmSkin, facts: RealmSkinFacts): boolean =>
  skin.aspect === undefined || skin.aspect === facts.aspect;

export const wardrobeFamilySkin = (family: WardrobeSkinFamily, aspect: AspectId | null): RealmSkin => {
  const targetAspect = family.aspectMatched ? (aspect ?? DEFAULT_PREVIEW_ASPECT) : undefined;
  return (
    REALM_SKINS.find((skin) => skin.code === family.code && skin.aspect === targetAspect) ??
    REALM_SKINS.find((skin) => skin.code === family.code) ??
    BASE_REALM_SKIN
  );
};

export const wardrobeFamilyStanding = (family: WardrobeSkinFamily, facts: RealmSkinFacts): RealmSkinStanding => {
  if (family.code === REALM_SKIN_FAMILIES.BASE_REALM_SKIN) return "owned";
  if (family.code === REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN) {
    return holdsRealmSkin({ ...facts, aspect: facts.aspect ?? DEFAULT_PREVIEW_ASPECT }, family.code) ? "owned" : "pass";
  }
  if (
    family.code === REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN ||
    family.code === REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN
  ) {
    return holdsRealmSkin(facts, family.code) ? "owned" : "event";
  }
  if (family.code === REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN) {
    return holdsRealmSkin(facts, family.code) ? "owned" : "wallet";
  }
  return facts.aspect !== null && holdsRealmSkin(facts, family.code) ? "owned" : "wonder";
};

export const wornRealmSkin = (facts: RealmSkinFacts): RealmSkin => {
  const code = wornRealmSkinFamily(facts, facts.equipped);
  return REALM_SKINS.find((skin) => skin.code === code && isSkinWearableOnRealm(skin, facts)) ?? BASE_REALM_SKIN;
};

export const wornWardrobeFamily = (facts: RealmSkinFacts): WardrobeSkinFamily =>
  WARDROBE_FAMILY_BY_CODE[wornRealmSkin(facts).code];

export const wearsDefaultSkin = (facts: RealmSkinFacts): boolean =>
  wornRealmSkin(facts).code === wornRealmSkin({ ...facts, equipped: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN }).code;

export const realmSkinIcon = (skin: RealmSkin, level: RealmLevels): IconMeaning => homeIcon(skin.paintings, level);
