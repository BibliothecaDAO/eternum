import { useMemo, useState } from "react";

import { useGame } from "@/hooks/context/game-context";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { playerNamePresentation, usePlayerAspect } from "@/hooks/use-player-aspect";
import { usePlayerDisplayName, usePlayerName } from "@/hooks/use-player-profile";
import { useSealHolder } from "@/hooks/use-seal-holder";
import { useWatchedSide } from "@/hooks/use-watched-side";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { hudPortraitUrl } from "@/ui/design-system/icon-meaning";
import { ATTACK_FORECAST_MODELS, configManager } from "@bibliothecadao/eternum";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import { sharedWords } from "@bibliothecadao/types";

import { useBaneCut } from "../day/bane-mark";
import { armyStaminaCosts, troopFigures } from "../deploy/troop-figures";
import { useArmyStamina, useOrderAt } from "../hud/army-order";
import type { InspectedOtherArmy } from "../hud/dock-armies";
import { useEnterConfirms } from "../hud/enter-confirms";
import { useArmyRelics } from "../relics/use-army-relics";
import { useRelicDock } from "../relics/use-relic-dock";
import { useApproachTile } from "../sites/approach";
import { useFightRefusal } from "../sites/fight-refusal";
import { useSelectedOwnArmy } from "../sites/selected-army";
import { readArmyCard } from "../sites/site-card-plan";
import {
  type AttackingArmy,
  confirmedByEnter,
  facingOf,
  type FightForecast,
  fightForecast,
  fightResult,
  isArmyLost,
  type SiteVerb,
  siteVerbFoot,
} from "../sites/site-card-screen";
import { useAttackerSummary, sendAttackOrder, siteVerb, useSiteAttack } from "../sites/tile-card";
import type { FoeDuel } from "../sites/foe-block-view";
import type { UnitDetailsSubject } from "../troops/unit-details";
import type { ArmyPanelView } from "./army-screen";
import { useOathsView } from "./use-oaths-view";

export interface EnemyFight {
  forecast: FightForecast;
  verb: SiteVerb | null;
  armyLost: boolean;
  duel: FoeDuel | null;
}

const useArmyOwner = ({ ownerAccount, ownerAspect }: InspectedOtherArmy): ArmyPanelView["owner"] => {
  const reading = usePlayerName(ownerAccount);
  const aspect = usePlayerAspect(ownerAccount, ownerAspect);
  const sealed = useSealHolder(ownerAccount);
  const seat = useWatchedSide(ownerAccount);
  if (ownerAccount === null || !reading) return undefined;
  return {
    reading,
    nameAspect: playerNamePresentation(reading, aspect, false),
    aspect: ownerAspect,
    sealed,
    seat,
  };
};

export const useEnemyFight = (inspected: InspectedOtherArmy, close: () => void): EnemyFight | undefined => {
  const { setup, account } = useGame();
  const actor = useSelectedOwnArmy();
  const owner = usePlayerDisplayName(inspected.ownerAccount);
  const attack = useSiteAttack(actor);
  const facts = useNativeFacts(ATTACK_FORECAST_MODELS);
  const canFight = inspected.side === "enemy" && configManager.isCommandEnabled("Battle") && actor !== null;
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
  const army: AttackingArmy | null = useAttackerSummary(actor);
  if (!canFight || !plan || !army) return undefined;

  const guard = plan.guard === undefined ? undefined : (plan.guard?.count ?? null);
  const facing = facingOf(army, guard, plan.fight);

  const attackEnemy = () => {
    const signer = account.account;
    if (!attack || !signer || armyId === null) return;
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
  const isFought = facing !== undefined && stamina !== undefined && armyId !== null && verb?.kind === "attack";

  return {
    forecast: {
      army,
      guard,
      facing,
      beast: undefined,
      enemyCategory: plan.guard?.type,
      figures: troopFigures(setup.store, configManager.getActiveGameId()),
      guardIcon: inspected.army.art,
      siteGuard: false,
    },
    verb,
    armyLost: isArmyLost(facing),
    duel: isFought
      ? {
          facing,
          verb,
          duel: { ownId: armyId, foeId: inspected.army.explorerId, stamina },
          army,
          title: [words.armyInspect.relation.enemy, owner].filter(Boolean).join(" · "),
          defender: sharedWords.frontierTroopNames[inspected.army.troopsFact.category].other,
          artUrl: hudPortraitUrl(inspected.army.troopsFact.category),
          close,
        }
      : null,
  };
};

const useOtherUnit = ({ army, side, row }: InspectedOtherArmy): UnitDetailsSubject => {
  const { setup } = useGame();
  return {
    role: side === "enemy" ? "enemyArmy" : "player",
    name: sharedWords.frontierTroopNames[army.troopsFact.category].other,
    art: army.art,
    category: army.troopsFact.category,
    strength: army.troops,
    figures: troopFigures(setup.store, configManager.getActiveGameId()),
    staminaCosts: armyStaminaCosts(setup.store, row),
  };
};

export const useOtherArmyPanel = (
  inspected: InspectedOtherArmy,
  fight: EnemyFight | undefined,
  receipt: ((look: HudLook) => UiNode) | undefined,
  close: () => void,
): ArmyPanelView => {
  const { army, side } = inspected;
  useEnterConfirms(fight && confirmedByEnter(fight.verb, fight.armyLost));
  const footOf = (look: HudLook) =>
    siteVerbFoot(fight?.verb ?? null, { site: army.label, look, lost: fight?.armyLost });
  const [wholeArmy, setWholeArmy] = useState<number | null>(null);
  const whole = fight !== undefined && wholeArmy === army.explorerId;
  const resultOf = (look: HudLook) => fightResult(fight?.forecast.facing, false, [], look);
  return {
    label: army.label,
    side,
    owner: useArmyOwner(inspected),
    unit: useOtherUnit(inspected),
    army: { ...army, category: army.troopsFact.category },
    bane: useBaneCut("Traveller") ?? undefined,
    oaths: useOathsView(army.explorerId),
    relics: useRelicDock(army.explorerId, useArmyRelics(army.explorerId), true),
    receipt,
    combat: fight && (({ look }) => [fightForecast(fight.forecast, look, resultOf(look)), footOf(look).line]),
    openWhole: whole ? undefined : () => setWholeArmy(army.explorerId),
    note: (look) => footOf(look).note,
    foot: (look) => footOf(look).actions ?? [],
    close: whole ? () => setWholeArmy(null) : close,
  };
};
