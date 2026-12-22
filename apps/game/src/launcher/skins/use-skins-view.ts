import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { aspects, RealmLevels, rankName, type AspectId } from "@bibliothecadao/types";
import { useState } from "react";

import { DEVICE_LIMIT_REACHED } from "@/hooks/context/gameplay-account-sync";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import {
  BASE_WARDROBE_FAMILY,
  DEFAULT_PREVIEW_ASPECT,
  REALM_RANKS,
  realmSkinIcon,
  type RealmSkinFacts,
  type RealmSkinStanding,
  WARDROBE_SKIN_FAMILIES,
  wardrobeFamilySkin,
  wardrobeFamilyStanding,
  type WardrobeSkinFamily,
  wearsDefaultSkin,
  wornWardrobeFamily,
} from "@/three/cosmetics/realm-skins";
import { aspectMeaning, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { type AccountStatePromptView, useAccountStatePrompt } from "@/shell/account-state";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { type CosmeticStanding, useCosmeticStanding } from "@/shell/cosmetics/cosmetic-facts";
import { useRealmSkinEquip } from "@/shell/cosmetics/realm-skin-equip";

export interface SkinCard {
  id: string;
  name: string;
  icon: IconMeaning;
  standing: RealmSkinStanding;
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
  | { kind: "locked"; label: string }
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
}

export interface SkinChoice {
  key: number;
  name: string;
  icon: IconMeaning;
  picked: boolean;
  pick: () => void;
}

export type SkinsView =
  | { state: "loading" }
  | {
      state: "ready";
      cards: readonly SkinCard[];
      shown: SkinShown;
      aspects: readonly SkinChoice[];
      ranks: readonly SkinChoice[];
      action: SkinAction;
    };

const NO_FACTS: CosmeticStanding = {
  facts: { skins: [], aspect: null, hasWonder: false, equipped: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN },
  rank: null,
  game: null,
  realm: null,
};

const LOCKED_LINES: Record<Exclude<RealmSkinStanding, "owned" | "wallet">, string> = {
  season: words.cosmetics.seasonOneHolders,
  event: words.cosmetics.eventExclusive,
  wonder: words.cosmetics.wonderOnly,
};

const isRank = (level: number | null): level is RealmLevels => REALM_RANKS.some((rank) => rank === level);

export const useSkinsView = (): SkinsView => {
  const standing = useCosmeticStanding();
  const { facts, rank, game, realm } = standing ?? NO_FACTS;
  const [chosenFamily, chooseFamily] = useState<WardrobeSkinFamily | null>(null);
  const [chosenRank, chooseRank] = useState<RealmLevels | null>(null);
  const [chosenAspect, chooseAspect] = useState<AspectId | null>(null);
  const worn = realm ? wornWardrobeFamily(facts) : undefined;
  const picked = chosenFamily ?? worn ?? BASE_WARDROBE_FAMILY;
  const ownRank = isRank(rank) ? rank : RealmLevels.Kingdom;
  const shownRank = chosenRank ?? ownRank;
  const shownAspect = picked.aspectMatched ? (chosenAspect ?? facts.aspect ?? DEFAULT_PREVIEW_ASPECT) : null;
  const action = useSkinAction({
    family: picked,
    facts,
    worn: picked.code === worn?.code,
    hasRealm: realm !== null,
    equipping: useRealmSkinEquip(game, realm),
  });
  if (!standing) return { state: "loading" };

  const skin = wardrobeFamilySkin(picked, shownAspect);
  return {
    state: "ready",
    cards: heldFirst(facts).map((family) => ({
      id: family.id,
      name: family.name,
      icon: realmSkinIcon(wardrobeFamilySkin(family, facts.aspect), ownRank),
      standing: wardrobeFamilyStanding(family, facts),
      worn: family.code === worn?.code,
      picked: family.code === picked.code,
      pick: () => {
        chooseFamily(family);
        chooseAspect(null);
      },
    })),
    shown: { code: picked.code, id: skin.id, aspect: shownAspect, rank: shownRank },
    aspects: picked.aspectMatched
      ? aspects.map(({ id, name }) => ({
          key: id,
          name,
          icon: aspectMeaning(id),
          picked: id === shownAspect,
          pick: () => chooseAspect(id),
        }))
      : [],
    ranks: REALM_RANKS.map((each) => ({
      key: each,
      name: rankName(each),
      icon: realmSkinIcon(skin, each),
      picked: each === shownRank,
      pick: () => chooseRank(each),
    })),
    action,
  };
};

const heldFirst = (facts: RealmSkinFacts): readonly WardrobeSkinFamily[] => {
  const isHeld = (family: WardrobeSkinFamily) => wardrobeFamilyStanding(family, facts) === "owned";
  return [...WARDROBE_SKIN_FAMILIES.filter(isHeld), ...WARDROBE_SKIN_FAMILIES.filter((family) => !isHeld(family))];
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
  if (standing !== "owned") return { kind: "locked", label: LOCKED_LINES[standing] };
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
