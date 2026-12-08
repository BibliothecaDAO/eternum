import { RESOURCE_PRODUCTION_MODELS } from "@bibliothecadao/eternum";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudChip } from "@/ui/design-system/kit/hud-elements";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { RequirementChips } from "@/ui/design-system/molecules/requirement-chips";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { describeCastleLevel } from "./castle-level";
import { ResourceManager } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { type ID, ResourcesIds, formatRate, resourceName } from "@bibliothecadao/types";
import { ResourceIcon } from "@/ui/design-system/molecules/resource-icon";
import { useStructureUpgrade } from "@/ui/modules/entity-details/hooks/use-structure-upgrade";
import { useRealmLevelUp } from "@/ui/modules/entity-details/hooks/use-realm-level-up";
import { MAX, REALM_LEVEL_WORDS, UPGRADE } from "@/ui/design-system/kit/words";

const SectionRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1">
    <span className="text-hud-label text-hud-muted">{label}</span>
    <div className="flex flex-wrap items-center gap-1.5">{children}</div>
  </div>
);

/** The realm's labor income as the chain produces it, the castle's and every workshop's together, per hour. */
const LaborRateRow = ({ structureId }: { structureId: ID }) => {
  const { setup } = useGame();
  useNativeRevision(RESOURCE_PRODUCTION_MODELS);
  const manager = new ResourceManager(setup.store, structureId);
  const timestamp = useCurrentDefaultTick();
  const perSecond =
    timestamp > 0 ? manager.productionData(ResourcesIds.Labor, timestamp)?.productionPerSecond : undefined;
  return (
    <SectionRow label={resourceName(ResourcesIds.Labor, false)}>
      <span data-tip={REALM_LEVEL_WORDS.laborProduction}>
        <HudChip tone="good">
          {formatRate(perSecond)}
          <ResourceIcon withTooltip={false} resource={ResourcesIds.Labor} size="xs" />
        </HudChip>
      </span>
    </SectionRow>
  );
};

/** What a castle level gives, from the game's rules. */
const LevelGains = ({ level }: { level: number }) => (
  <p className="text-hud-label text-hud-muted">{describeCastleLevel(level)}</p>
);

export const RealmUpgradeCompact = () => {
  const ordersAllowed = useUIStore(canIssueOrders);
  const structureEntityId = useUIStore((state) => state.structureEntityId);

  const upgradeInfo = useStructureUpgrade(structureEntityId);
  const levelUp = useRealmLevelUp(structureEntityId);
  if (!upgradeInfo || !levelUp) return null;

  if (!upgradeInfo.isOwner || !ordersAllowed) {
    return (
      <div className="flex flex-col gap-2">
        <SectionRow label={REALM_LEVEL_WORDS.settlementLevel}>
          <HudChip>{upgradeInfo.currentLevelName}</HudChip>
        </SectionRow>
      </div>
    );
  }

  if (levelUp.mode === "max") {
    return (
      <div className="flex flex-col gap-2.5">
        <LaborRateRow structureId={structureEntityId} />
        <SectionRow label={UPGRADE}>
          <span data-tip={REALM_LEVEL_WORDS.maxLevel}>
            <HudChip>
              <Icon name="crown" size={14} />
              {MAX}
            </HudChip>
          </span>
        </SectionRow>
        <LevelGains level={upgradeInfo.currentLevel} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      <LaborRateRow structureId={structureEntityId} />

      <SectionRow label={levelUp.word}>
        <RequirementChips requirements={levelUp.requirements} />
      </SectionRow>
      {levelUp.nextLevel > 0 && <LevelGains level={levelUp.nextLevel} />}

      <div className="flex justify-center pt-1">
        <HudButton
          kind="primary"
          size="sm"
          icon={levelUp.mode === "provision" ? "pickaxe" : "chevron-up"}
          disabled={!levelUp.ready}
          onClick={levelUp.run}
        >
          {levelUp.refusal ?? levelUp.word}
        </HudButton>
      </div>
    </div>
  );
};
