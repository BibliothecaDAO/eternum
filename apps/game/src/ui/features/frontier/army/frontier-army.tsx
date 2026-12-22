import { useGame } from "@/hooks/context/game-context";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import type { Side } from "@/tokens";
import { HudChip, HudSheet, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { ATTACK_FORECAST_MODELS, configManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import type { AspectId } from "@bibliothecadao/types";
import { useMemo, useState, type ReactNode } from "react";
import { armyStaminaCosts, troopFigures, type ArmyStaminaCosts } from "../deploy/troop-figures";
import { useArmyStamina, useOrderAt } from "../hud/army-order";
import { type DockArmy, type InspectedOtherArmy, useDockArmies } from "../hud/dock-armies";
import { ArmyFillRelics } from "../relics/army-fill-relics";
import { ArmyRelicSlots } from "../relics/army-relic-slots";
import { useApproachTile } from "../sites/approach";
import { useFightRefusal } from "../sites/fight-refusal";
import { useSelectedOwnArmy } from "../sites/selected-army";
import { readArmyCard } from "../sites/site-card-plan";
import { facingOf, FightForecast, isArmyLost, SiteVerbFoot } from "../sites/site-card-view";
import { attackerSummaryOf, sendAttackOrder, siteVerb, useSiteAttack } from "../sites/tile-card";
import { useArmySpireStatus } from "../spire-card";
import { ArmyDeleteButton, ArmyDeleteConfirm } from "./army-delete";
import { ArmyDetail } from "./army-panel";
import { ArmyRefill, NextRefillLine, useArmyShowsRefill } from "./army-refill";
import { ArmyOathEffects, ArmyOathSockets } from "./oath-slots";

export const FrontierArmy = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const { setup } = useGame();
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  const row = army
    ? setup.store.get("ExplorerTroops", { game_id: realm.game_id, explorer_id: BigInt(army.explorerId) })
    : undefined;
  return army ? (
    <ArmyPanel
      key={army.explorerId}
      side="own"
      army={army}
      figures={troopFigures(setup.store, realm.game_id)}
      staminaCosts={row ? armyStaminaCosts(setup.store, row) : undefined}
      onClose={onClose}
    />
  ) : null;
};

export const InspectedArmyCard = ({
  inspected,
  receipt,
  onClose,
}: {
  inspected: InspectedOtherArmy;
  receipt?: ReactNode;
  onClose: () => void;
}) => {
  const { setup } = useGame();
  const gameId = configManager.getActiveGameId();
  const figures = troopFigures(setup.store, gameId);
  const staminaCosts = armyStaminaCosts(setup.store, inspected.row);
  const combat = useEnemyArmyCombat(inspected, figures);
  return (
    <ArmyPanel
      key={inspected.army.explorerId}
      side={inspected.side}
      ownerAccount={inspected.ownerAccount}
      ownerAspect={inspected.ownerAspect}
      army={inspected.army}
      figures={figures}
      staminaCosts={staminaCosts}
      receipt={receipt}
      combat={combat}
      onClose={onClose}
    />
  );
};

interface ArmyPanelCombat {
  arena: ReactNode;
  foot: ReactNode;
}

const useEnemyArmyCombat = (
  inspected: InspectedOtherArmy,
  figures: ReturnType<typeof troopFigures>,
): ArmyPanelCombat | undefined => {
  const { setup, account } = useGame();
  const actor = useSelectedOwnArmy();
  const attack = useSiteAttack(actor);
  const facts = useNativeFacts(ATTACK_FORECAST_MODELS);
  const battleEnabled = configManager.isCommandEnabled("Battle");
  const canFight = inspected.side === "enemy" && battleEnabled && actor !== null;
  const plan = useMemo(
    () => (canFight ? readArmyCard(facts.store, inspected.row, attack) : null),
    [attack, canFight, facts, inspected.row],
  );
  const approach = useOrderAt(
    useApproachTile(inspected.tile.hexCoords, canFight && plan !== null && !plan.blocked && !plan.inReach),
  );
  const armyId = actor ? safeInteger(actor.army.explorer_id) : null;
  const stamina = useArmyStamina(armyId, plan?.attackStamina ?? 0);
  const inFlight = useInFlight("army", armyId)?.order;
  const refused = useFightRefusal(armyId, inspected.army.explorerId);

  if (!canFight || !plan || !actor) return undefined;

  const attackerSummary = attackerSummaryOf(setup.store, actor.army);
  const guardCount = plan.guard === undefined ? undefined : (plan.guard?.count ?? null);
  const facing = facingOf(attackerSummary, guardCount, plan.fight);
  const lost = facing !== undefined && isArmyLost(facing);

  const attackEnemy = () => {
    if (!attack || !account.account || armyId === null) return;
    const signer = account.account;
    void sendAttackOrder({
      armyId,
      targetId: inspected.army.explorerId,
      send: () =>
        setup.systemCalls.attack_explorer_vs_explorer({
          signer,
          aggressor_id: armyId,
          defender_id: inspected.army.explorerId,
          steal_resources: [],
        }),
    });
  };

  const verb = siteVerb({
    hasArmy: true,
    blocked: plan.blocked,
    inReach: plan.inReach,
    approach,
    stamina,
    attack: { stamina: plan.attackStamina, inFlight, refused, onAttack: attackEnemy },
  });

  return {
    arena: (
      <FightForecast
        army={attackerSummary}
        guard={guardCount}
        facing={facing}
        beast={undefined}
        enemyCategory={plan.guard?.type}
        figures={figures}
        guardIcon={inspected.army.art}
        siteGuard={false}
      />
    ),
    foot: <SiteVerbFoot verb={verb} site={inspected.army.label} armyLost={lost} onRealm={undefined} />,
  };
};

const OwnArmyFoot = ({ army, onDelete }: { army: DockArmy; onDelete: () => void }) => {
  const spire = useArmySpireStatus(army.explorerId);
  return (
    <HudWindowFoot>
      <span className="army-foot__verbs">
        <ArmyFillRelics explorerId={army.explorerId} ethereal={army.ethereal} />
        {spire}
        <ArmyDeleteButton army={army} onPress={onDelete} />
      </span>
    </HudWindowFoot>
  );
};

const ArmyPanel = ({
  side = "own",
  ownerAccount = null,
  ownerAspect = null,
  army,
  figures,
  staminaCosts,
  receipt,
  combat,
  onClose,
}: {
  side?: Side | null;
  ownerAccount?: bigint | string | null;
  ownerAspect?: AspectId | null;
  army: DockArmy;
  figures: ReturnType<typeof troopFigures>;
  staminaCosts: ArmyStaminaCosts | undefined;
  receipt?: ReactNode;
  combat?: ArmyPanelCombat;
  onClose: () => void;
}) => {
  const isOwn = side === "own";
  const [deleting, setDeleting] = useState(false);
  const canRefill = useArmyShowsRefill(army);
  if (isOwn && !army.stamina) return null;
  const cue =
    side === "ally" || side === "enemy" ? <HudChip side={side}>{words.armyInspect.relation[side]}</HudChip> : undefined;
  return (
    <HudSheet label={army.label} cue={cue} onClose={onClose}>
      <ArmyDetail
        owner={isOwn ? undefined : ownerAccount}
        ownerAspect={isOwn ? null : ownerAspect}
        side={side}
        army={{ ...army, category: army.troopsFact.category, figures, staminaCosts, stamina: army.stamina }}
        refill={isOwn && canRefill ? <ArmyRefill army={army} spelled /> : undefined}
        nextRefill={isOwn && canRefill ? <NextRefillLine army={army} /> : undefined}
      />
      <ArmyOathSockets explorerId={army.explorerId} readOnly={!isOwn} />
      <ArmyOathEffects explorerId={army.explorerId} />
      <ArmyRelicSlots explorerId={army.explorerId} readOnly={!isOwn} />
      {receipt}
      {combat?.arena}
      {isOwn && deleting && <ArmyDeleteConfirm army={army} onCancel={() => setDeleting(false)} onDeleted={onClose} />}
      {isOwn ? <OwnArmyFoot army={army} onDelete={() => setDeleting(true)} /> : (combat?.foot ?? null)}
    </HudSheet>
  );
};
