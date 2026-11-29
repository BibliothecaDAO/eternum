import { playUnitCommandSound } from "@/audio/unit-command-audio";
import { useGame } from "@/hooks/context/game-context";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { HudChip, HudSheet, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { ARMY_INSPECT_WORDS } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { extractReadableErrorMessage } from "@/utils/error-message";
import { ATTACK_FORECAST_MODELS, configManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import type { AspectId } from "@bibliothecadao/types";
import { useMemo, useState, type ReactNode } from "react";
import { armyStaminaCosts, troopFigures, type ArmyStaminaCosts } from "../deploy/troop-figures";
import { useArmyStamina, useOrderAt } from "../hud/army-order";
import { armyArt, type ArmyRelation, type DockArmy, type InspectedOtherArmy, useDockArmies } from "../hud/dock-armies";
import { ArmyRelicSlots } from "../relics/army-relic-slots";
import { useApproachTile } from "../sites/approach";
import { fightIsSent, fightWasNotSent, useFightRefusal } from "../sites/fight-refusal";
import { useSelectedOwnArmy } from "../sites/selected-army";
import { readArmyCard } from "../sites/site-card-plan";
import { facingOf, FightPanel, isArmyLost, SiteVerbFoot } from "../sites/site-card-view";
import { ATTACK_NOT_SENT, siteVerb, useSiteAttack, wholeTroops } from "../sites/tile-card";
import { useArmySpireStatus } from "../spire-card";
import { ArmyDeleteButton, ArmyDeleteConfirm } from "./army-delete";
import { ArmyDetail } from "./army-panel";
import { ArmyRefill, useArmyRefillAvailable } from "./army-refill";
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
      relation="own"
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
      relation={inspected.relation}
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
  const canFight = inspected.relation === "enemy" && battleEnabled && actor !== null;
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

  if (!canFight || !plan || plan.blocked || !actor) return undefined;

  const attackerSummary = {
    art: armyArt(actor.army.troops),
    troops: wholeTroops(actor.army),
    category: actor.army.troops.category,
    staminaCosts: armyStaminaCosts(setup.store, actor.army),
  };
  const guardCount = plan.guard === undefined ? undefined : (plan.guard?.count ?? null);
  const facing = facingOf(attackerSummary, guardCount, plan.fight);
  const lost = facing !== undefined && isArmyLost(facing);

  const attackEnemy = async () => {
    if (!attack || !account.account || armyId === null) return;
    const signer = account.account;
    let sent = false;
    try {
      await sendOnce("army", armyId, { order: "attack" }, () => {
        sent = true;
        fightIsSent();
        playUnitCommandSound("attack");
        return setup.systemCalls.attack_explorer_vs_explorer({
          signer,
          aggressor_id: armyId,
          defender_id: inspected.army.explorerId,
          steal_resources: [],
        });
      });
    } catch (error) {
      fightWasNotSent({
        armyId,
        targetId: inspected.army.explorerId,
        line: extractReadableErrorMessage(error, ATTACK_NOT_SENT),
      });
      if (sent) toast.failed(error, ATTACK_NOT_SENT);
    }
  };

  const verb = siteVerb({
    hasArmy: true,
    inReach: plan.inReach,
    approach,
    stamina,
    attack: { stamina: plan.attackStamina, inFlight, refused, onAttack: () => void attackEnemy() },
  });

  return {
    arena: (
      <FightPanel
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
  const canRefill = useArmyRefillAvailable(army);
  const refill = canRefill ? <ArmyRefill army={army} /> : undefined;
  return (
    <HudWindowFoot>
      <span className="army-foot__verbs">
        {refill}
        {spire}
        <ArmyDeleteButton army={army} onPress={onDelete} />
      </span>
    </HudWindowFoot>
  );
};

export const ArmyPanel = ({
  relation = "own",
  ownerAccount = null,
  ownerAspect = null,
  army,
  figures,
  staminaCosts,
  receipt,
  combat,
  onClose,
}: {
  relation?: ArmyRelation;
  ownerAccount?: bigint | string | null;
  ownerAspect?: AspectId | null;
  army: DockArmy;
  figures: ReturnType<typeof troopFigures>;
  staminaCosts: ArmyStaminaCosts | undefined;
  receipt?: ReactNode;
  combat?: ArmyPanelCombat;
  onClose: () => void;
}) => {
  const isOwn = relation === "own";
  const [deleting, setDeleting] = useState(false);
  if (isOwn && !army.stamina) return null;
  const cue = isOwn ? undefined : (
    <HudChip tone={relation === "ally" ? "good" : "bad"}>{ARMY_INSPECT_WORDS.relation[relation]}</HudChip>
  );
  return (
    <HudSheet label={army.label} cue={cue} onClose={onClose}>
      <ArmyDetail
        owner={isOwn ? undefined : ownerAccount}
        ownerAspect={isOwn ? null : ownerAspect}
        relation={relation}
        army={{ ...army, category: army.troopsFact.category, figures, staminaCosts, stamina: army.stamina }}
      />
      <ArmyOathSockets explorerId={army.explorerId} readOnly={!isOwn} />
      <ArmyOathEffects explorerId={army.explorerId} />
      <ArmyRelicSlots explorerId={army.explorerId} ethereal={army.ethereal} readOnly={!isOwn} />
      {receipt}
      {combat?.arena}
      {isOwn && deleting && <ArmyDeleteConfirm army={army} onCancel={() => setDeleting(false)} onDeleted={onClose} />}
      {isOwn ? <OwnArmyFoot army={army} onDelete={() => setDeleting(true)} /> : (combat?.foot ?? null)}
    </HudSheet>
  );
};
