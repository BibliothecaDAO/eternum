import "./cosmetics-page.css";

import { aspectName, aspects, RealmLevels, rankName, type AspectId } from "@bibliothecadao/types";
import { useState } from "react";
import { Navigate } from "react-router-dom";

import {
  BASE_WARDROBE_FAMILY,
  DEFAULT_PREVIEW_ASPECT,
  REALM_RANKS,
  WARDROBE_SKIN_FAMILIES,
  realmSkinIcon,
  wardrobeFamilySkin,
  wardrobeFamilyStanding,
  wearsDefaultSkin,
  wornRealmSkin,
  wornWardrobeFamily,
  type RealmSkinFacts,
  type RealmSkinStanding,
  type WardrobeSkinFamily,
} from "@/three/cosmetics/realm-skins";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppChip, AppPanel, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { COSMETICS_WORDS, TRY_AGAIN } from "@/ui/design-system/kit/words";
import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { DEVICE_LIMIT_REACHED, isAccountStatePrompt } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";

import { AccountStatePrompt } from "../account-state";
import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { PROFILE_PATH } from "../profile/settings-route";
import { FRAGMENTS_PATH } from "../shop/fragments-route";
import { useRequestSignIn } from "../sign-in/connect";
import { type CosmeticStanding, useCosmeticStanding } from "./cosmetic-facts";
import { COSMETICS_HASH } from "./cosmetics-route";
import { useRealmSkinEquip } from "./realm-skin-equip";

const isRank = (level: number | null): level is RealmLevels => REALM_RANKS.some((rank) => rank === level);

const ownedFamiliesOf = (facts: RealmSkinFacts) =>
  WARDROBE_SKIN_FAMILIES.filter((family) => wardrobeFamilyStanding(family, facts) === "owned");

const lockedFamiliesOf = (facts: RealmSkinFacts) =>
  WARDROBE_SKIN_FAMILIES.filter((family) => wardrobeFamilyStanding(family, facts) !== "owned");

const lockedSubtitleOf = (standing: RealmSkinStanding) => {
  if (standing === "pass") return COSMETICS_WORDS.unlockInPass;
  if (standing === "event") return COSMETICS_WORDS.eventExclusive;
  return COSMETICS_WORDS.wonderOnly;
};

const WearingPill = ({
  family,
  facts,
  rank,
}: {
  family: WardrobeSkinFamily;
  facts: RealmSkinFacts;
  rank: RealmLevels;
}) => {
  const skin = wardrobeFamilySkin(family, facts.aspect);
  return (
    <div className="cosmetics__wearing" data-wearing={family.id}>
      <Icon name={realmSkinIcon(skin, rank)} size={24} />
      <span className="cosmetics__wearing-label">{COSMETICS_WORDS.wearing}</span>
      <strong className="cosmetics__wearing-name">{family.name}</strong>
      {facts.aspect !== null && (
        <>
          <span className="cosmetics__wearing-dot" aria-hidden="true" />
          <span className="cosmetics__wearing-aspect">
            <AspectMark aspect={facts.aspect} size={15} decorative />
            {COSMETICS_WORDS.realmOfAspect(aspectName(facts.aspect))}
          </span>
        </>
      )}
    </div>
  );
};

export const CosmeticsPage = () => {
  const layout = useLayout();
  const standing = useCosmeticStanding();
  if (layout !== "desktop") return <Navigate to={{ pathname: PROFILE_PATH, hash: COSMETICS_HASH }} replace />;
  return (
    <PageFrame title={COSMETICS_WORDS.title} aside={standing && <WornPill standing={standing} />}>
      <CosmeticsWorkspace />
    </PageFrame>
  );
};

const WornPill = ({ standing: { facts, rank, realm } }: { standing: CosmeticStanding }) => {
  const worn = realm ? wornWardrobeFamily(facts) : undefined;
  return worn && <WearingPill family={worn} facts={facts} rank={isRank(rank) ? rank : RealmLevels.Kingdom} />;
};

export const CosmeticsWorkspace = () => {
  const standing = useCosmeticStanding();
  return standing ? <Wardrobe standing={standing} /> : <AppSkeleton rows={4} />;
};

const Wardrobe = ({ standing: { facts, rank, game, realm } }: { standing: CosmeticStanding }) => {
  const layout = useLayout();
  const [chosen, pick] = useState<WardrobeSkinFamily | null>(null);
  const worn = realm ? wornWardrobeFamily(facts) : undefined;
  const picked = chosen ?? worn ?? BASE_WARDROBE_FAMILY;
  const equipping = useRealmSkinEquip(game, realm);
  const owned = ownedFamiliesOf(facts);
  const locked = lockedFamiliesOf(facts);
  const realmRank = isRank(rank) ? rank : null;
  const cardRank = realmRank ?? RealmLevels.Kingdom;

  return (
    <div className="cosmetics" data-cosmetics>
      <div className="cosmetics__categories">
        <AppChip tone="gold">{COSMETICS_WORDS.realms}</AppChip>
        <span className="cosmetics__soon">
          {COSMETICS_WORDS.armies}
          <AppChip>{COSMETICS_WORDS.soon}</AppChip>
        </span>
      </div>
      {layout !== "desktop" && worn && <WearingPill family={worn} facts={facts} rank={cardRank} />}
      <div className="cosmetics__workspace">
        <FamilyPreview
          family={picked}
          facts={facts}
          worn={picked.code === worn?.code}
          hasRealm={realm !== null}
          rank={realmRank}
          equipping={equipping}
        />
        <div className="cosmetics__shelves">
          <WardrobeShelf
            shelf="owned"
            title={COSMETICS_WORDS.yourSkins}
            cue={COSMETICS_WORDS.unlockedOf(owned.length, WARDROBE_SKIN_FAMILIES.length)}
            families={owned}
            facts={facts}
            rank={cardRank}
            worn={worn}
            picked={picked}
            onPick={pick}
          />
          {locked.length > 0 && (
            <WardrobeShelf
              shelf="locked"
              title={COSMETICS_WORDS.locked}
              cue={COSMETICS_WORDS.lockedCue}
              families={locked}
              facts={facts}
              rank={cardRank}
              worn={worn}
              picked={picked}
              onPick={pick}
            />
          )}
        </div>
      </div>
    </div>
  );
};

const WardrobeShelf = ({
  shelf,
  title,
  cue,
  families,
  facts,
  rank,
  worn,
  picked,
  onPick,
}: {
  shelf: "owned" | "locked";
  title: string;
  cue: string;
  families: readonly WardrobeSkinFamily[];
  facts: RealmSkinFacts;
  rank: RealmLevels;
  worn: WardrobeSkinFamily | undefined;
  picked: WardrobeSkinFamily;
  onPick: (family: WardrobeSkinFamily) => void;
}) => (
  <AppPanel title={title} cue={cue}>
    <CardGrid className="cosmetics__cards" data-shelf={shelf} data-equal-rows="">
      {families.map((family) => {
        const standing = wardrobeFamilyStanding(family, facts);
        return (
          <li key={family.id}>
            <FamilyCard
              family={family}
              standing={standing}
              facts={facts}
              rank={rank}
              worn={family.code === worn?.code}
              picked={family.code === picked.code}
              onPick={onPick}
            />
          </li>
        );
      })}
    </CardGrid>
  </AppPanel>
);

const FamilyCard = ({
  family,
  standing,
  facts,
  rank,
  worn,
  picked,
  onPick,
}: {
  family: WardrobeSkinFamily;
  standing: RealmSkinStanding;
  facts: RealmSkinFacts;
  rank: RealmLevels;
  worn: boolean;
  picked: boolean;
  onPick: (family: WardrobeSkinFamily) => void;
}) => {
  const skin = wardrobeFamilySkin(family, facts.aspect);
  const subtitle = standing === "owned" ? family.subtitle : lockedSubtitleOf(standing);
  return (
    <button
      type="button"
      className="app-choice cosmetics__card"
      data-skin={family.id}
      data-standing={standing}
      data-equipped={worn ? "true" : undefined}
      aria-pressed={picked}
      onClick={() => onPick(family)}
    >
      {worn && (
        <span className="cosmetics__equipped-badge" data-standing="equipped">
          <span aria-hidden="true">✓</span>
          {COSMETICS_WORDS.equipped}
        </span>
      )}
      {standing !== "owned" && (
        <span className="cosmetics__lock-badge" aria-hidden="true">
          <Icon name="lock" size={12} />
        </span>
      )}
      <span className="cosmetics__art">
        <Icon name={realmSkinIcon(skin, rank)} size={54} />
      </span>
      <span className="cosmetics__card-info">
        <span className="cosmetics__name">{family.name}</span>
        <span className="cosmetics__card-sub">{subtitle}</span>
        {family.aspectMatched && (
          <span className="cosmetics__card-aspects" aria-hidden="true">
            {aspects.map(({ id }) => (
              <span key={id} className="cosmetics__card-aspect" data-yours={id === facts.aspect ? "true" : undefined}>
                <AspectMark aspect={id} size={13} decorative />
              </span>
            ))}
          </span>
        )}
      </span>
    </button>
  );
};

const FamilyPreview = ({
  family,
  facts,
  worn,
  hasRealm,
  rank,
  equipping,
}: {
  family: WardrobeSkinFamily;
  facts: RealmSkinFacts;
  worn: boolean;
  hasRealm: boolean;
  rank: RealmLevels | null;
  equipping: ReturnType<typeof useRealmSkinEquip>;
}) => {
  const [chosenRank, pickRank] = useState<RealmLevels | null>(null);
  const [chosenAspect, pickAspect] = useState<{ family: string; aspect: AspectId } | null>(null);
  const shownRank = chosenRank ?? rank ?? RealmLevels.Kingdom;
  const shownAspect: AspectId | null = family.aspectMatched
    ? ((chosenAspect?.family === family.id ? chosenAspect.aspect : null) ?? facts.aspect ?? DEFAULT_PREVIEW_ASPECT)
    : null;
  const shownSkin = wardrobeFamilySkin(family, shownAspect);
  const standing = wardrobeFamilyStanding(family, facts);
  const icon = realmSkinIcon(shownSkin, shownRank);
  const rankChip =
    rank !== null && shownRank === rank ? COSMETICS_WORDS.yourRankBadge(rankName(shownRank)) : rankName(shownRank);
  const scopeCue = family.aspectMatched ? COSMETICS_WORDS.matchesRealmAspect : COSMETICS_WORDS.sameOnAnyRealm;
  const flatNote =
    family.code === REALM_SKIN_FAMILIES.BASE_REALM_SKIN
      ? COSMETICS_WORDS.defaultLookNote
      : COSMETICS_WORDS.notAspectGated;

  return (
    <AppPanel title={family.name} cue={scopeCue} className="cosmetics__preview">
      <div
        className="cosmetics__stage"
        data-preview={shownSkin.id}
        data-preview-family={family.id}
        data-rank={shownRank}
        data-equipped={worn ? "true" : undefined}
        data-locked={standing !== "owned" ? "true" : undefined}
      >
        <span className="cosmetics__stage-pill cosmetics__stage-pill--rank">{rankChip}</span>
        <StageCornerBadge worn={worn} shownAspect={shownAspect} realmAspect={facts.aspect} />
        <Icon name={icon} size={196} />
        <span className="cosmetics__matching">
          <span>{COSMETICS_WORDS.mapAndHud}</span>
          <Icon name={icon} size={26} />
          <Icon name={icon} size={18} />
        </span>
      </div>

      {family.aspectMatched ? (
        <CardGrid as="div" className="cosmetics__aspects" role="group" aria-label={COSMETICS_WORDS.matchesRealmAspect}>
          {aspects.map(({ id }) => {
            const yours = id === facts.aspect;
            return (
              <button
                key={id}
                type="button"
                className="app-choice cosmetics__aspect"
                data-preview-aspect={id}
                data-yours={yours ? "true" : undefined}
                aria-pressed={id === shownAspect}
                onClick={() => pickAspect({ family: family.id, aspect: id })}
              >
                <AspectMark aspect={id} size={15} decorative />
                <span>{aspectName(id)}</span>
                {yours && <span className="cosmetics__yours-badge">{COSMETICS_WORDS.yours}</span>}
              </button>
            );
          })}
        </CardGrid>
      ) : (
        <p className="cosmetics__aspect-note">{flatNote}</p>
      )}

      <CardGrid as="div" className="cosmetics__ranks">
        {REALM_RANKS.map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={each === shownRank}
            className="app-choice cosmetics__rank"
            onClick={() => pickRank(each)}
          >
            <Icon name={realmSkinIcon(shownSkin, each)} size={44} />
            <span>{rankName(each)}</span>
          </button>
        ))}
      </CardGrid>

      <FamilyAction
        family={family}
        standing={standing}
        worn={worn}
        hasRealm={hasRealm}
        facts={facts}
        equipping={equipping}
      />
    </AppPanel>
  );
};

const StageCornerBadge = ({
  worn,
  shownAspect,
  realmAspect,
}: {
  worn: boolean;
  shownAspect: AspectId | null;
  realmAspect: AspectId | null;
}) => {
  if (worn) {
    return (
      <span className="cosmetics__stage-pill cosmetics__stage-pill--equipped" data-standing="equipped">
        <span aria-hidden="true">✓</span>
        {COSMETICS_WORDS.equipped}
      </span>
    );
  }
  if (shownAspect !== null) {
    const label =
      shownAspect === realmAspect ? COSMETICS_WORDS.aspectYours(aspectName(shownAspect)) : aspectName(shownAspect);
    return (
      <span className="cosmetics__stage-pill cosmetics__stage-pill--aspect">
        <AspectMark aspect={shownAspect} size={14} decorative />
        <span>{label}</span>
      </span>
    );
  }
  return <span className="cosmetics__stage-pill cosmetics__stage-pill--aspect">{COSMETICS_WORDS.allAspects}</span>;
};

const FamilyAction = ({
  family,
  standing,
  worn,
  hasRealm,
  facts,
  equipping,
}: {
  family: WardrobeSkinFamily;
  standing: RealmSkinStanding;
  worn: boolean;
  hasRealm: boolean;
  facts: RealmSkinFacts;
  equipping: ReturnType<typeof useRealmSkinEquip>;
}) => {
  if (standing === "owned") {
    return <OwnedFamilyAction family={family} worn={worn} hasRealm={hasRealm} facts={facts} equipping={equipping} />;
  }
  if (standing === "pass") {
    return (
      <AppButton kind="secondary" icon="fragment" to={FRAGMENTS_PATH}>
        {COSMETICS_WORDS.unlockInPass}
      </AppButton>
    );
  }
  if (standing === "event") {
    return (
      <AppButton kind="secondary" icon="lock" disabled>
        {COSMETICS_WORDS.eventExclusive}
      </AppButton>
    );
  }
  return (
    <AppButton kind="secondary" icon="lock" disabled>
      {COSMETICS_WORDS.wonderOnly}
    </AppButton>
  );
};

const OwnedFamilyAction = ({
  family,
  worn,
  hasRealm,
  facts,
  equipping,
}: {
  family: WardrobeSkinFamily;
  worn: boolean;
  hasRealm: boolean;
  facts: RealmSkinFacts;
  equipping: ReturnType<typeof useRealmSkinEquip>;
}) => {
  const identity = useIdentitySession();
  const requestSignIn = useRequestSignIn();
  const accountState = useAccountStore((state) => state.provisioningError);
  const { equip, sending, failed } = equipping;

  if (identity.status === "loading") return <AppSkeleton rows={1} />;
  if (identity.status !== "signed-in") {
    return (
      <AppButton kind="primary" onClick={() => requestSignIn()}>
        {COSMETICS_WORDS.connectToEquip}
      </AppButton>
    );
  }
  if (isAccountStatePrompt(accountState)) return <AccountStatePrompt />;
  const defaultCode = REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN;
  const baseCode = REALM_SKIN_FAMILIES.BASE_REALM_SKIN;
  const canResetToAuto = !wearsDefaultSkin(facts);
  if (accountState === DEVICE_LIMIT_REACHED) {
    const resetCode = canResetToAuto ? defaultCode : baseCode;
    const action = worn ? resetCode : family.code;
    const canRetry = equip && sending === null && failed === action;
    return <AccountStatePrompt onRetry={canRetry ? () => void equip(action) : undefined} />;
  }
  if (!hasRealm) {
    return (
      <p className="cosmetics__note" data-not-wearable="">
        {COSMETICS_WORDS.settleToEquip}
      </p>
    );
  }
  if (family.aspectMatched && facts.aspect === null) {
    return (
      <p className="cosmetics__note" data-not-wearable="">
        {COSMETICS_WORDS.needsRealmAspect}
      </p>
    );
  }
  if (!equip) {
    return <p className="cosmetics__note">{COSMETICS_WORDS.equipUnavailable}</p>;
  }

  const busyFor = (code: number) => (sending === code ? COSMETICS_WORDS.equipping : undefined);
  const wordFor = (code: number, word: string) => (failed === code ? TRY_AGAIN : word);

  if (!worn) {
    return (
      <AppButton
        kind="primary"
        busy={busyFor(family.code)}
        disabled={sending !== null}
        onClick={() => void equip(family.code)}
      >
        {wordFor(family.code, COSMETICS_WORDS.equip)}
      </AppButton>
    );
  }
  const resetAction = canResetToAuto
    ? { code: defaultCode, label: COSMETICS_WORDS.useAuto }
    : family.code !== baseCode
      ? { code: baseCode, label: COSMETICS_WORDS.useBase }
      : null;
  return (
    <div className="cosmetics__actions">
      <div className="cosmetics__equipped-status" data-standing="equipped">
        <span aria-hidden="true">✓</span>
        {COSMETICS_WORDS.equipped}
      </div>
      {resetAction && (
        <AppButton
          kind="secondary"
          busy={busyFor(resetAction.code)}
          disabled={sending !== null}
          onClick={() => void equip(resetAction.code)}
        >
          {wordFor(resetAction.code, resetAction.label)}
        </AppButton>
      )}
    </div>
  );
};

export const RealmCosmeticsShortcut = ({ onOpen }: { onOpen: () => void }) => {
  const standing = useCosmeticStanding();
  if (!standing) return <AppSkeleton rows={1} />;
  const { facts, rank } = standing;
  const unlocked = ownedFamiliesOf(facts).length;
  return (
    <AppPanel>
      <div className="cosmetics-shortcut" data-cosmetics-shortcut>
        <Icon name={realmSkinIcon(wornRealmSkin(facts), isRank(rank) ? rank : RealmLevels.Kingdom)} size={56} />
        <span>
          <strong>{COSMETICS_WORDS.shortcutTitle}</strong>
          <span>{COSMETICS_WORDS.shortcutLine(unlocked, WARDROBE_SKIN_FAMILIES.length)}</span>
        </span>
        <AppButton kind="primary" onClick={onOpen}>
          {COSMETICS_WORDS.open}
        </AppButton>
      </div>
    </AppPanel>
  );
};
