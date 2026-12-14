import { Icon as SemanticIcon } from "@/ui/design-system/icon";

import { memo } from "react";

import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { CompactDefenseDisplay } from "@/ui/features/military";
import { HudPanel, HudPortrait } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { buildVillageTimerSummary } from "@/ui/shared/lib/village-timers";
import {
  sharedWords,
  ID,
  StructureType,
  formatAmount,
  formatRate,
  formatWait,
  resourceName,
} from "@bibliothecadao/types";
import { isSite, toHexString } from "@bibliothecadao/eternum";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import { usePlayerProfile } from "@/hooks/use-player-profile";
import { playerPortraitUrl } from "@/services/identity/player-portrait";

import { useStructureEntityDetail } from "../hooks/use-structure-entity-detail";
import { useStructureProductionSummary } from "../structure-production-summary";
import { MergedResourcePanel } from "@/ui/features/world/containers/left-facets/merged-resource-panel";

interface StructureBannerEntityDetailProps {
  structureEntityId: ID;
  className?: string;
  /**
   * Skip the owner bubble (avatar / player name / structure name). Used on the LeftStructureColumn where the picker pill already
   * names the active structure — the owner header would otherwise duplicate
   * it.
   */
  hideOwner?: boolean;
  /**
   * Optional thin "STRUCTURE TILE · (col, row)"-style label rendered as a small
   * band above the avatar in the owner bubble. Set by the right-side tile
   * inspector so we don't need a second header bubble above this one.
   */
  coordsLabel?: string;
  /**
   * Optional action rendered to the right of {@link coordsLabel} (typically the
   * Re-sync button surfaced by the right-side inspector). Without a coordsLabel
   * the action is ignored.
   */
  headerAction?: React.ReactNode;
}

const VillageTimerChip = ({ label, value, title }: { label: string; value: string; title?: string }) => (
  <div className="rounded border border-hud-divider bg-hud-well px-1.5 py-1" title={title}>
    <div className="text-hud-label text-hud-muted">{label}</div>
    <div className="mt-0.5 text-hud-label leading-none text-hud-ink">{value}</div>
  </div>
);

type FindGain = NonNullable<ReturnType<typeof useStructureEntityDetail>["gains"]>[number];

const FindGainFigure = ({ gain }: { gain: FindGain }) => {
  const figure = "amount" in gain ? formatAmount(gain.amount) : formatRate(gain.perSecond);
  return (
    <span role="img" aria-label={`${figure} ${resourceName(gain.resource, false)}`}>
      <SemanticIcon name={resourceMeaning(gain.resource)} size={20} />
      {figure}
    </span>
  );
};

const FindGains = ({ gains }: { gains: readonly FindGain[] }) => {
  const firstCapture = gains.filter((gain) => gain.firstCapture);
  return (
    <p className="ui-price flex-wrap" data-find-gains>
      {gains
        .filter((gain) => !gain.firstCapture)
        .map((gain) => (
          <FindGainFigure key={gain.resource} gain={gain} />
        ))}
      {firstCapture.map((gain) => (
        <FindGainFigure key={`first-${gain.resource}`} gain={gain} />
      ))}
      {firstCapture.length > 0 && <span data-first-capture>{words.entityDetail.onFirstCapture}</span>}
    </p>
  );
};

export const StructureBannerEntityDetail = memo(
  ({
    structureEntityId,
    className,
    hideOwner = false,
    coordsLabel,
    headerAction,
  }: StructureBannerEntityDetailProps) => {
    const {
      structure,
      ownerDisplayName,
      structureDetails,
      structureName,
      typeLabel,
      icon,
      gains,
      resources,
      guards,
      guardSlots,
      isMine,
      isLoadingStructure,
    } = useStructureEntityDetail({ structureEntityId });
    const currentBlockTimestamp = useCurrentBlockTimestamp();

    const productionSummary = useStructureProductionSummary(structure, resources);
    const ownerAddress =
      structure?.owner !== undefined && structure.owner !== null && structure.owner !== 0n
        ? toHexString(structure.owner)
        : null;
    const ownerProfile = usePlayerProfile(ownerAddress);
    const ownerAvatarUrl =
      ownerAddress && ownerProfile.known ? playerPortraitUrl(ownerAddress, ownerProfile.portrait) : null;

    const rawCategory = structure?.base?.category;
    if (isLoadingStructure) {
      return (
        <div className="mt-2 flex h-full items-center justify-center">
          <SemanticIcon name="refresh" className="animate-spin" />
        </div>
      );
    }

    if (!structure || !structureDetails) return null;
    const structureCategory =
      rawCategory === undefined || rawCategory === null ? undefined : (Number(rawCategory) as StructureType);
    const site = structureCategory !== undefined && isSite(structureCategory) ? typeLabel : undefined;
    const title = site ? words.siteTitle(structureName, site, undefined) : structureName;
    const shouldRenderVillageTimers = structureCategory === StructureType.Village;
    const villageTimerSummary = shouldRenderVillageTimers
      ? buildVillageTimerSummary({
          createdAtTimestamp: structure.base?.created_at,
          currentBlockTimestamp,
        })
      : null;
    const militiaUnlockLabel = villageTimerSummary
      ? villageTimerSummary.militiaUnlockRemainingSeconds > 0
        ? formatWait(villageTimerSummary.militiaUnlockRemainingSeconds)
        : words.entityDetail.ready
      : sharedWords.unknown;
    const ownerInitial = (ownerDisplayName || "?").charAt(0).toUpperCase();
    const guardCue =
      guards === undefined
        ? sharedWords.unknown
        : `${guards.filter((guard) => guard.troops.count > 0n).length}/${guardSlots.length}`;

    return (
      <HudPanel className={cn("min-w-0", className)} divided bodyClassName="flex flex-col">
        {/* Owner bubble — visible on the right-side tile inspector. Hidden on
            the LeftStructureColumn where the picker already names the
            structure being controlled. */}
        {!hideOwner && (
          <HudPanel
            kind="section"
            title={coordsLabel ?? ownerDisplayName ?? words.entityDetail.owner}
            cue={coordsLabel ? headerAction : title}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-hud-ink">
                {ownerAvatarUrl ? (
                  <HudPortrait src={ownerAvatarUrl} label={words.entityDetail.avatar(ownerDisplayName)} />
                ) : (
                  <HudPortrait initial={ownerInitial} label={ownerDisplayName ?? words.entityDetail.unknown} />
                )}
                <div className="min-w-0">
                  <p className="truncate text-hud-title text-hud-ink">{ownerDisplayName}</p>
                  <span className="flex min-w-0 items-center gap-1 text-hud-body text-hud-ink">
                    {site && icon && <SemanticIcon name={icon} size={24} />}
                    <span className="truncate">{title}</span>
                  </span>
                </div>
              </div>
            </div>
          </HudPanel>
        )}

        {shouldRenderVillageTimers && (
          <HudPanel kind="section" title={words.villageInfoTitle}>
            <div className="grid grid-cols-3 gap-1">
              <VillageTimerChip
                label={words.entityDetail.militia}
                value={militiaUnlockLabel}
                title={words.entityDetail.militiaTimer}
              />
            </div>
          </HudPanel>
        )}

        {/* Guards: every slot the structure has, an empty one opening the deploy picker for its owner. */}
        <HudPanel kind="section" title={words.entityDetail.guards} icon={"defend" as const} cue={guardCue}>
          {guards === undefined ? (
            <p className="text-hud-body text-hud-muted">{words.entityDetail.loadingGuards}</p>
          ) : guardSlots.length > 0 ? (
            <CompactDefenseDisplay
              guards={guards}
              slots={guardSlots}
              structureId={safeInteger(structure.entity_id)}
              canManageDefense={isMine}
            />
          ) : (
            <p className="text-hud-body text-hud-muted">{words.entityDetail.noDefenders}</p>
          )}
        </HudPanel>

        {gains ? (
          <HudPanel kind="section" title={words.entityDetail.gives} icon="production">
            <FindGains gains={gains} />
          </HudPanel>
        ) : (
          <HudPanel kind="section" title="Resources" icon={"production" as const}>
            {resources ? (
              <MergedResourcePanel resources={resources} productionSummary={productionSummary} />
            ) : (
              <p className="text-hud-body text-hud-muted">{words.entityDetail.noResources}</p>
            )}
          </HudPanel>
        )}
      </HudPanel>
    );
  },
);
StructureBannerEntityDetail.displayName = "StructureBannerEntityDetail";
