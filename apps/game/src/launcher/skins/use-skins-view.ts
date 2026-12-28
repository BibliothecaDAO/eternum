import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import {
  ASPECT_KNIGHT_SKINS,
  aspectName,
  aspects,
  GIFT_ARCHER_SKIN,
  RealmLevels,
  rankName,
  sharedWords,
  troopSkinFor,
  type AspectId,
  type TroopSkin,
} from "@bibliothecadao/types";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

import { DEVICE_LIMIT_REACHED } from "@/hooks/context/gameplay-account-sync";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import {
  BASE_WARDROBE_FAMILY,
  DEFAULT_PREVIEW_ASPECT,
  REALM_RANKS,
  type RealmSkinFacts,
  type RealmSkinStanding,
  WARDROBE_SKIN_FAMILIES,
  wardrobeFamilySkin,
  wardrobeFamilyStanding,
  type WardrobeSkinFamily,
  wearsDefaultSkin,
  wornWardrobeFamily,
} from "@/three/cosmetics/realm-skins";
import type { ShownCastle } from "@/three/launcher/castle-model";
import type { RealmColours, SoldierSkins } from "@/three/launcher/skins";
import type { SkinsSight } from "@/three/launcher/skins-stand";
import { troopSkinMeaning } from "@/ui/design-system/domain-icon-meaning";
import { castlePictureUrl, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { type AccountStatePromptView, useAccountStatePrompt } from "@/shell/account-state";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { type CosmeticStanding, useCosmeticStanding } from "@/shell/cosmetics/cosmetic-facts";
import { ARMY_SKINS_HASH } from "@/shell/cosmetics/cosmetics-route";
import { useRealmSkinEquip } from "@/shell/cosmetics/realm-skin-equip";

export interface SkinCard {
  id: string;
  name: string;
  pictureUrl: string;
  standing: RealmSkinStanding;
  worn: boolean;
  picked: boolean;
  pick: () => void;
}

export interface ArmySkinChoice {
  id: string;
  name: string;
  pictureUrl: string;
  held: boolean;
  inSeal: boolean;
  worn: boolean;
  picked: boolean;
  pick: () => void;
}

interface EquipButton {
  label: string;
  busy?: string;
  disabled: boolean;
  press: () => void;
}

export type SkinAction =
  | { kind: "loading" }
  | { kind: "note"; line: string }
  | { kind: "locked" }
  | { kind: "army" }
  | { kind: "seal" }
  | { kind: "gift" }
  | { kind: "wallet" }
  | { kind: "sign-in"; press: () => void }
  | { kind: "account"; prompt: AccountStatePromptView }
  | { kind: "equip"; button: EquipButton }
  | { kind: "worn"; reset: EquipButton | null };

export interface SkinShown {
  code: number;
  id: string;
  aspect: AspectId | null;
  rank: RealmLevels;
  soldiers: SoldierSkins;
}

export interface SkinChoice {
  key: number;
  name: string;
  picked: boolean;
  pick: () => void;
}

export type SkinsView =
  | { state: "loading"; section: SkinsSight }
  | {
      state: "ready";
      section: SkinsSight;
      open: (section: SkinsSight) => void;
      name: string;
      line: string;
      cards: readonly SkinCard[];
      armySkins: readonly ArmySkinChoice[];
      shown: SkinShown;
      ranks: readonly SkinChoice[];
      action: SkinAction;
    };

const NO_FACTS: CosmeticStanding = {
  facts: { skins: [], aspect: null, hasWonder: false, equipped: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN },
  rank: null,
  game: null,
  realm: null,
};

const LOCKED_LINES: Record<Exclude<RealmSkinStanding, "owned">, string> = {
  wallet: words.cosmetics.connectStarknetWallet,
  season: words.cosmetics.seasonOneHolders,
  event: words.cosmetics.eventExclusive,
  wonder: words.cosmetics.wonderOnly,
};

const lockLineOf = (family: WardrobeSkinFamily, facts: RealmSkinFacts): string | null => {
  const standing = wardrobeFamilyStanding(family, facts);
  return standing === "owned" ? null : LOCKED_LINES[standing];
};

interface ArmySkin {
  skin: TroopSkin;
  name: string;
  aspect: AspectId | null;
  whenMissing: string;
}

const ARMY_SKINS: readonly ArmySkin[] = [
  ...aspects.map(({ id }) => ({
    skin: ASPECT_KNIGHT_SKINS[id],
    name: words.armySkins.knights[id],
    aspect: id,
    whenMissing: words.armySkins.withTheSeal(Object.values(ASPECT_KNIGHT_SKINS).length),
  })),
  {
    skin: GIFT_ARCHER_SKIN,
    name: words.armySkins.archer,
    aspect: null,
    whenMissing: words.armySkins.withFirstPurchase,
  },
];

const isHeld = ({ skin }: ArmySkin, { skins }: RealmSkinFacts) => skins.includes(skin.skin);

const isWorn = (army: ArmySkin, facts: RealmSkinFacts) =>
  isHeld(army, facts) && troopSkinFor(army.skin.troop, facts.aspect) === army.skin;

const armySkinLine = (army: ArmySkin, facts: RealmSkinFacts): string => {
  if (!isHeld(army, facts)) return army.whenMissing;
  return army.aspect === null || isWorn(army, facts)
    ? words.armySkins.wornBy(sharedWords.frontierTroopNames[army.skin.troop].other)
    : words.armySkins.wornWhenPlaying(aspectName(army.aspect));
};

const armyAction = (army: ArmySkin, facts: RealmSkinFacts): SkinAction => {
  if (isHeld(army, facts)) return { kind: "army" };
  return { kind: army.aspect === null ? "gift" : "seal" };
};

const soldierSkins = (facts: RealmSkinFacts, chosen: ArmySkin | null): SoldierSkins =>
  new Map(
    [...ARMY_SKINS.filter((army) => isWorn(army, facts)), ...(chosen ? [chosen] : [])].map(({ skin }) => [
      skin.troop,
      skin,
    ]),
  );

const isRank = (level: number | null): level is RealmLevels => REALM_RANKS.some((rank) => rank === level);

interface OwnLook {
  castle: ShownCastle | null;
  soldiers: SoldierSkins;
  colours: RealmColours | null;
}

export const ownLookOf = ({ facts, rank, realm }: CosmeticStanding): OwnLook => {
  const { code, aspectMatched } = wornWardrobeFamily(facts);
  const castle = realm && isRank(rank) ? { code, aspect: aspectMatched ? facts.aspect : null, rank } : null;
  const colours = realm && { order: realm.order || undefined, aspect: realm.aspect };
  return { castle, soldiers: soldierSkins(facts, null), colours };
};

const castlePicture = (family: WardrobeSkinFamily, aspect: AspectId | null, rank: RealmLevels): string =>
  castlePictureUrl(wardrobeFamilySkin(family, aspect).id, rank);

const armyPicture = ({ skin }: ArmySkin): string => iconUrl(troopSkinMeaning(skin), 256);

const usePicturesAtHand = (aspect: AspectId | null): void => {
  useEffect(() => {
    const castles = REALM_RANKS.flatMap((rank) =>
      WARDROBE_SKIN_FAMILIES.map((family) => castlePicture(family, aspect, rank)),
    );
    const held = [...castles, ...ARMY_SKINS.map(armyPicture)].map((url) => {
      const picture = new Image();
      picture.src = url;
      return picture;
    });
    return () => void held.splice(0);
  }, [aspect]);
};

const useOpenedSection = () => {
  const { hash } = useLocation();
  return useState<SkinsSight>(hash === ARMY_SKINS_HASH ? "army" : "castle");
};

export const useSkinsView = (): SkinsView => {
  const standing = useCosmeticStanding();
  const { facts, rank, game, realm } = standing ?? NO_FACTS;
  usePicturesAtHand(facts.aspect);
  const [chosenFamily, chooseFamily] = useState<WardrobeSkinFamily | null>(null);
  const [section, openSection] = useOpenedSection();
  const [chosenArmySkin, chooseArmySkin] = useState<ArmySkin | null>(null);
  const [chosenRank, chooseRank] = useState<RealmLevels | null>(null);
  const worn = realm ? wornWardrobeFamily(facts) : undefined;
  const picked = chosenFamily ?? worn ?? BASE_WARDROBE_FAMILY;
  const ownRank = isRank(rank) ? rank : RealmLevels.Kingdom;
  const shownRank = chosenRank ?? ownRank;
  const shownAspect = picked.aspectMatched ? (facts.aspect ?? DEFAULT_PREVIEW_ASPECT) : null;
  const action = useSkinAction({
    family: picked,
    facts,
    worn: picked.code === worn?.code,
    hasRealm: realm !== null,
    equipping: useRealmSkinEquip(game, realm),
  });
  if (!standing) return { state: "loading", section };
  const ownArmySkin = ARMY_SKINS.find((army) => isWorn(army, facts)) ?? ARMY_SKINS[0]!;
  const armySkin = section === "army" ? (chosenArmySkin ?? ownArmySkin) : null;

  const skin = wardrobeFamilySkin(picked, shownAspect);
  return {
    state: "ready",
    section,
    open: (next) => {
      openSection(next);
      chooseArmySkin(null);
    },
    name: armySkin ? armySkin.name : picked.name,
    line: armySkin ? armySkinLine(armySkin, facts) : (lockLineOf(picked, facts) ?? picked.subtitle),
    cards: WARDROBE_SKIN_FAMILIES.map((family) => ({
      id: family.id,
      name: family.name,
      pictureUrl: castlePicture(family, facts.aspect, shownRank),
      standing: wardrobeFamilyStanding(family, facts),
      worn: family.code === worn?.code,
      picked: armySkin === null && family.code === picked.code,
      pick: () => chooseFamily(family),
    })),
    armySkins: ARMY_SKINS.map((army) => ({
      id: army.skin.paint,
      name: army.name,
      pictureUrl: armyPicture(army),
      held: isHeld(army, facts),
      inSeal: army.aspect !== null,
      worn: isWorn(army, facts),
      picked: army === armySkin,
      pick: () => chooseArmySkin(army),
    })),
    shown: {
      code: picked.code,
      id: skin.id,
      aspect: shownAspect,
      rank: shownRank,
      soldiers: soldierSkins(facts, armySkin),
    },
    ranks: REALM_RANKS.map((each) => ({
      key: each,
      name: rankName(each),
      picked: each === shownRank,
      pick: () => chooseRank(each),
    })),
    action: armySkin ? armyAction(armySkin, facts) : action,
  };
};

function useSkinAction({
  family,
  facts,
  worn,
  hasRealm,
  equipping: { equip, sending, failed },
}: {
  family: WardrobeSkinFamily;
  facts: RealmSkinFacts;
  worn: boolean;
  hasRealm: boolean;
  equipping: ReturnType<typeof useRealmSkinEquip>;
}): SkinAction {
  const identity = useIdentitySession();
  const requestSignIn = useRequestSignIn();
  const accountState = useAccountStore((state) => state.provisioningError);
  const resetCode = wearsDefaultSkin(facts)
    ? REALM_SKIN_FAMILIES.BASE_REALM_SKIN
    : REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN;
  const wanted = worn ? resetCode : family.code;
  const canRetry = accountState === DEVICE_LIMIT_REACHED && equip !== null && sending === null && failed === wanted;
  const prompt = useAccountStatePrompt(canRetry ? () => void equip(wanted) : undefined);

  const standing = wardrobeFamilyStanding(family, facts);
  if (standing === "wallet") return { kind: "wallet" };
  if (standing !== "owned") return { kind: "locked" };
  if (identity.status === "loading") return { kind: "loading" };
  if (identity.status !== "signed-in") return { kind: "sign-in", press: () => requestSignIn() };
  if (prompt) return { kind: "account", prompt };
  if (!hasRealm) return note(words.cosmetics.settleToEquip);
  if (family.aspectMatched && facts.aspect === null) return note(words.cosmetics.needsRealmAspect);
  if (!equip) return note(words.cosmetics.equipUnavailable);

  const buttonFor = (code: number, label: string): EquipButton => ({
    label: failed === code ? words.tryAgain : label,
    busy: sending === code ? words.cosmetics.equipping : undefined,
    disabled: sending !== null,
    press: () => void equip(code),
  });
  if (!worn) return { kind: "equip", button: buttonFor(family.code, words.cosmetics.equip) };
  if (!wearsDefaultSkin(facts)) return { kind: "worn", reset: buttonFor(resetCode, words.cosmetics.useAuto) };
  return {
    kind: "worn",
    reset: family.code === resetCode ? null : buttonFor(resetCode, words.cosmetics.useBase),
  };
}

const note = (line: string): SkinAction => ({ kind: "note", line });
