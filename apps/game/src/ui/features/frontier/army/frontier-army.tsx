import { useGame } from "@/hooks/context/game-context";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import type { Side } from "@/tokens";
import { HudChip, HudSheet } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { ATTACK_FORECAST_MODELS, configManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import type { AspectId } from "@bibliothecadao/types";
import { useMemo, type ReactNode } from "react";
import { armyStaminaCosts, troopFigures, type ArmyStaminaCosts } from "../deploy/troop-figures";
import { useArmyStamina, useOrderAt } from "../hud/army-order";
import { type DockArmy, type InspectedOtherArmy, useDockArmies } from "../hud/dock-armies";
import { ArmyRelicSlots } from "../relics/army-relic-slots";
import { useApproachTile } from "../sites/approach";
import { useFightRefusal } from "../sites/fight-refusal";
import { useSelectedOwnArmy } from "../sites/selected-army";
import { readArmyCard } from "../sites/site-card-plan";
import { facingOf, FightForecast, isArmyLost, SiteVerbFoot } from "../sites/site-card-view";
import { attackerSummaryOf, sendAttackOrder, siteVerb, useSiteAttack } from "../sites/tile-card";
import { useFrameSheet } from "../use-frame-sheet";
import { ArmyDetail } from "./army-panel";
import { armyPanel } from "./army-screen";
import { ArmyOathEffects, ArmyOathSockets } from "./oath-slots";
import { useOwnArmyPanel } from "./use-own-army-panel";

export const FrontierArmy = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  return army?.stamina ? <OwnArmyPanel key={army.explorerId} army={army} onClose={onClose} /> : null;
};

const OwnArmyPanel = ({ army, onClose }: { army: DockArmy; onClose: () => void }) => {
  const view = useOwnArmyPanel(army, onClose);
  useFrameSheet({ label: view.label, close: onClose, build: (space) => armyPanel(view, space) });
  return null;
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
    <InspectedArmyPanel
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

const InspectedArmyPanel = ({
  side,
  ownerAccount,
  ownerAspect,
  army,
  figures,
  staminaCosts,
  receipt,
  combat,
  onClose,
}: {
  side: Side | null;
  ownerAccount: bigint | null;
  ownerAspect: AspectId | null;
  army: DockArmy;
  figures: ReturnType<typeof troopFigures>;
  staminaCosts: ArmyStaminaCosts | undefined;
  receipt?: ReactNode;
  combat?: ArmyPanelCombat;
  onClose: () => void;
}) => {
  const cue =
    side === "ally" || side === "enemy" ? <HudChip side={side}>{words.armyInspect.relation[side]}</HudChip> : undefined;
  return (
    <HudSheet label={army.label} cue={cue} onClose={onClose}>
      <ArmyDetail
        owner={ownerAccount}
        ownerAspect={ownerAspect}
        side={side}
        army={{ ...army, category: army.troopsFact.category, figures, staminaCosts, stamina: army.stamina }}
      />
      <ArmyOathSockets explorerId={army.explorerId} />
      <ArmyOathEffects explorerId={army.explorerId} />
      <ArmyRelicSlots explorerId={army.explorerId} />
      {receipt}
      {combat?.arena}
      {combat?.foot}
    </HudSheet>
  );
};
