import { REALM_SKIN_FAMILIES, selectedTroopSkin, troopSkinSlot } from "@bibliothecadao/eternum";
import {
  ASPECT_KNIGHT_SKINS,
  GIFT_ARCHER_SKIN,
  RealmLevels,
  rankName,
  TROOP_SKINS,
  knightSkinAspect,
  aspectName,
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
import { iconUrl, castlePictureUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { type AccountStatePromptView, useAccountStatePrompt } from "@/shell/account-state";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { type CosmeticStanding, useCosmeticStanding } from "@/shell/cosmetics/cosmetic-facts";
import { ARMY_SKINS_HASH } from "@/shell/cosmetics/cosmetics-route";
import { useAccountSkinEquip } from "@/shell/cosmetics/account-skin-equip";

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
  soldier?: TroopSkin["troop"];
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
  get wallet() {
    return words.cosmetics.connectStarknetWallet;
  },
  get season() {
    return words.cosmetics.seasonOneHolders;
  },
  get event() {
    return words.cosmetics.eventExclusive;
  },
  get wonder() {
    return words.cosmetics.wonderOnly;
  },
};

const lockLineOf = (family: WardrobeSkinFamily, facts: RealmSkinFacts): string | null => {
  const standing = wardrobeFamilyStanding(family, facts);
  return standing === "owned" ? null : LOCKED_LINES[standing];
};

const isHeld = (skin: TroopSkin, facts: RealmSkinFacts) => facts.skins.includes(skin.skin);

const isWorn = (skin: TroopSkin, facts: RealmSkinFacts) =>
  isHeld(skin, facts) && selectedTroopSkin(skin.troop, facts.aspect, facts.slots?.[troopSkinSlot(skin.troop)]) === skin;

const armySkinLine = (skin: TroopSkin, facts: RealmSkinFacts): string => {
  if (isHeld(skin, facts)) return isWorn(skin, facts) ? words.cosmetics.equipped : words.cosmetics.states.owned;
  return skin === GIFT_ARCHER_SKIN ? words.armySkins.withFirstPurchase : words.armySkins.withTheSeal;
};

const armyName = (skin: TroopSkin) => {
  const aspect = knightSkinAspect(skin);
  return aspect ? aspectName(aspect) : words.armySkins.archer;
};

const initialArmySkin = (facts: RealmSkinFacts) =>
  TROOP_SKINS.find((skin) => isWorn(skin, facts)) ?? ASPECT_KNIGHT_SKINS[facts.aspect ?? DEFAULT_PREVIEW_ASPECT];

export const soldierSkins = (facts: RealmSkinFacts, chosen: TroopSkin | null): SoldierSkins => {
  const soldiers = new Map(TROOP_SKINS.filter((skin) => isWorn(skin, facts)).map((skin) => [skin.troop, skin]));
  if (chosen) soldiers.set(chosen.troop, chosen);
  return soldiers;
};

const isRank = (level: number | null): level is RealmLevels => REALM_RANKS.some((rank) => rank === level);

interface OwnLook {
  castle: ShownCastle | null;
  soldiers: SoldierSkins;
  colours: RealmColours | null;
}

export const ownLookOf = ({ facts, rank, realm }: CosmeticStanding): OwnLook => {
  const { code, aspectMatched } = previewFamily(facts);
  const castle = {
    code,
    aspect: aspectMatched ? (facts.aspect ?? DEFAULT_PREVIEW_ASPECT) : null,
    rank: isRank(rank) ? rank : RealmLevels.Kingdom,
  };
  const colours = realm && { order: realm.order || undefined, aspect: realm.aspect };
  return { castle, soldiers: soldierSkins(facts, null), colours };
};

export const castlePicture = (family: WardrobeSkinFamily, aspect: AspectId | null, rank: RealmLevels): string =>
  castlePictureUrl(wardrobeFamilySkin(family, aspect).id, rank);

const armyPicture = (skin: TroopSkin): string => iconUrl(troopSkinMeaning(skin), 256);

const previewFamily = (facts: RealmSkinFacts) =>
  wornWardrobeFamily(
    facts.equipped === REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN && facts.aspect === null
      ? { ...facts, aspect: DEFAULT_PREVIEW_ASPECT }
      : facts,
  );

const usePicturesAtHand = (aspect: AspectId | null | undefined): void => {
  useEffect(() => {
    if (aspect === undefined) return;
    const castles = REALM_RANKS.flatMap((rank) =>
      WARDROBE_SKIN_FAMILIES.map((family) => castlePicture(family, aspect, rank)),
    );
    const held = [...castles, ...TROOP_SKINS.map(armyPicture)].map((url) => {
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
  usePicturesAtHand(standing?.facts.aspect);
  const [chosenFamily, chooseFamily] = useState<WardrobeSkinFamily | null>(null);
  const [section, openSection] = useOpenedSection();
  const [chosenArmy, chooseArmy] = useState<TroopSkin | null>(null);
  const [chosenRank, chooseRank] = useState<RealmLevels | null>(null);
  const worn = realm || facts.slots?.[0] !== undefined || facts.equipped ? previewFamily(facts) : undefined;
  const picked = chosenFamily ?? worn ?? BASE_WARDROBE_FAMILY;
  const ownRank = isRank(rank) ? rank : RealmLevels.Kingdom;
  const shownRank = chosenRank ?? ownRank;
  const shownAspect = picked.aspectMatched ? (facts.aspect ?? DEFAULT_PREVIEW_ASPECT) : null;
  const armySkin = section === "army" ? (chosenArmy ?? initialArmySkin(facts)) : null;
  const action = useSkinAction({
    family: picked,
    facts,
    armySkin,
    worn: armySkin ? isWorn(armySkin, facts) : picked.code === worn?.code,
    equipping: useAccountSkinEquip(game, facts, armySkin ? troopSkinSlot(armySkin.troop) : 0),
  });
  if (!standing) return { state: "loading", section };

  const skin = wardrobeFamilySkin(picked, shownAspect);
  return {
    state: "ready",
    section,
    open: (next) => {
      openSection(next);
      chooseArmy(null);
    },
    name: armySkin ? armyName(armySkin) : picked.name,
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
    armySkins: TROOP_SKINS.map((army) => ({
      id: army.paint,
      name: armyName(army),
      pictureUrl: armyPicture(army),
      held: isHeld(army, facts),
      inSeal: army !== GIFT_ARCHER_SKIN,
      worn: isWorn(army, facts),
      picked: army === armySkin,
      pick: () => chooseArmy(army),
    })),
    shown: {
      code: picked.code,
      id: skin.id,
      aspect: shownAspect,
      rank: shownRank,
      soldiers: soldierSkins(facts, armySkin),
      soldier: armySkin?.troop,
    },
    ranks: REALM_RANKS.map((each) => ({
      key: each,
      name: rankName(each),
      picked: each === shownRank,
      pick: () => chooseRank(each),
    })),
    action,
  };
};

function useSkinAction({
  family,
  facts,
  worn,
  armySkin,
  equipping: { equip, sending, failed },
}: {
  family: WardrobeSkinFamily;
  facts: RealmSkinFacts;
  worn: boolean;
  armySkin: TroopSkin | null;
  equipping: ReturnType<typeof useAccountSkinEquip>;
}): SkinAction {
  const identity = useIdentitySession();
  const requestSignIn = useRequestSignIn();
  const accountState = useAccountStore((state) => state.provisioningError);
  const automatic = !armySkin && !facts.slots?.[0] && wearsDefaultSkin(facts);
  const resetCode = automatic ? REALM_SKIN_FAMILIES.BASE_REALM_SKIN : REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN;
  const wanted = worn ? resetCode : (armySkin?.skin ?? family.code);
  const canRetry = accountState === DEVICE_LIMIT_REACHED && equip !== null && sending === null && failed === wanted;
  const prompt = useAccountStatePrompt(canRetry ? () => void equip(wanted) : undefined);

  if (armySkin && !isHeld(armySkin, facts)) return { kind: armySkin === GIFT_ARCHER_SKIN ? "gift" : "seal" };
  const standing = armySkin ? "owned" : wardrobeFamilyStanding(family, facts);
  if (standing === "wallet") return { kind: "wallet" };
  if (standing !== "owned") return { kind: "locked" };
  if (identity.status === "loading") return { kind: "loading" };
  if (identity.status !== "signed-in") return { kind: "sign-in", press: () => requestSignIn() };
  if (prompt) return { kind: "account", prompt };
  if (!equip) return note(words.cosmetics.equipUnavailable);

  const buttonFor = (code: number, label: string): EquipButton => ({
    label: failed === code ? words.tryAgain : label,
    busy: sending === code ? words.cosmetics.equipping : undefined,
    disabled: sending !== null,
    press: () => void equip(code),
  });
  if (!worn) return { kind: "equip", button: buttonFor(wanted, words.cosmetics.equip) };
  if (armySkin) return { kind: "worn", reset: buttonFor(resetCode, words.cosmetics.useBase) };
  if (!automatic) return { kind: "worn", reset: buttonFor(resetCode, words.cosmetics.useAuto) };
  return {
    kind: "worn",
    reset: family.code === resetCode ? null : buttonFor(resetCode, words.cosmetics.useBase),
  };
}

const note = (line: string): SkinAction => ({ kind: "note", line });
