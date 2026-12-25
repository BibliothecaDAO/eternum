import { TROOP_MEANING_MODELS } from "@/ui/design-system/domain-icon-meaning";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { playUnitCommandSound } from "@/audio/unit-command-audio";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useWorldSpatialTiles } from "@/hooks/use-world-spatial-tiles";
import { holdFightFigures } from "@/three/combat/fight-hold";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { toast } from "@/ui/features/event-feed/notify";

import { canIssueOrders, useIsWatching } from "@/utils/can-issue-orders";
import { extractReadableErrorMessage } from "@/utils/error-message";
import {
  ATTACK_FORECAST_MODELS,
  configManager,
  DEEP_PAYOUT_MODELS,
  getStructureName,
  StaminaManager,
} from "@bibliothecadao/eternum";
import { resolveExplorerTroops } from "@bibliothecadao/eternum/troop-stamina";
import { words } from "@/ui/design-system/kit/words";
import {
  safeInteger,
  type GameClientSetup,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import type { TileSpatialRenderable } from "@bibliothecadao/eternum/game-sync";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { useCallback, useEffect, useMemo } from "react";
import { reachMoments } from "../opening/opening-store";

import { useFrontierRealm, useGoToFrontierPlace } from "../frontier-home";
import { useVeilBoss } from "../use-veil-boss";
import { armyStaminaCosts, troopFigures } from "../deploy/troop-figures";
import { type ArmyOrder, type Cost, isCovered, useArmyStamina, useOrderAt } from "../hud/army-order";
import { readArmyMeaning } from "../hud/dock-armies";
import { useApproachTile } from "./approach";
import { fightIsSent, fightWasNotSent, useFightRefusal } from "./fight-refusal";
import { useOnlyOwnArmyBeside, useSelectedOwnArmy } from "./selected-army";
import { readSiteCard, type SiteAttack, type SiteCardPlan } from "./site-card-plan";
import type { SiteCard, SiteVerb } from "./site-card-screen";
import { SiteCardView } from "./site-card-view";

const SITE_MODELS = [
  ...ATTACK_FORECAST_MODELS,
  ...DEEP_PAYOUT_MODELS,
  "ExpeditionSite",
  "DeepShadow",
  "GameRelease",
  "Structure",
  "TileOccupancy",
  "ResourceBalance",
  "ResourceProduction",
  "RealmResearch",
] as const;

/** The resources a clear pays home, by the icon the card draws them with. */

type AttackTarget = {
  kind: "site";
  site: NativeRows["ExpeditionSite"];
  structure: NativeRows["Structure"];
  tile: TileSpatialRenderable;
};

export const useSelectedTarget = (): AttackTarget | null => {
  const { isMapView } = useQuery();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const hexes = useMemo(() => (selectedHex ? [selectedHex] : []), [selectedHex]);
  const [tile] = useWorldSpatialTiles(hexes);
  const shown = isMapView && tile?.occupierIsStructure ? tile : null;
  const select = useCallback((store: NativeFactStore) => (shown ? standingSite(store, shown) : null), [shown]);
  return useNativeSelection(SITE_MODELS, select);
};

const standingSite = (store: NativeFactStore, tile: TileSpatialRenderable): AttackTarget | null => {
  const key = { game_id: configManager.getActiveGameId(), entity_id: tile.occupierId };
  const site = store.get("ExpeditionSite", key);
  if (!site || site.clear) return null;
  return { kind: "site", site, structure: store.require("Structure", key), tile };
};

const targetId = (target: AttackTarget): number => safeInteger(target.site.entity_id);

export const TileCard = ({
  selected,
  onClose,
  receipt,
}: {
  selected: AttackTarget;
  onClose: () => void;
  receipt?: SiteCard["receipt"];
}) => {
  const { setup, account } = useGame();
  const picked = useSelectedOwnArmy();
  const realm = useFrontierRealm();
  const standing = useVeilBoss(realm);
  const boss = standing?.siteId === selected.site.entity_id ? standing : undefined;
  const beside = useOnlyOwnArmyBeside(picked || !boss ? null : selected.tile.hexCoords);
  const actor = picked ?? beside;
  const mayOrder = useUIStore(canIssueOrders);
  const watching = useIsWatching();
  const attack = useSiteAttack(actor);
  const siteTile = selected.tile.hexCoords;
  const readPlan = useCallback(
    (store: NativeFactStore) => readSiteCard(store, selected.site, selected.structure, attack),
    [attack, selected],
  );
  const plan = useTickSelection(SITE_MODELS, readPlan);
  // Finding a guard opens the fight preview's line; the account keeps it, so a guard met once is never met afresh.
  const metGuard = plan.guard !== undefined;
  useEffect(() => {
    if (metGuard) void reachMoments(["guard"]);
  }, [metGuard]);
  const approach = useOrderAt(useApproachTile(siteTile, actor !== null && !plan.inReach));
  const stamina = useArmyStamina(actor ? safeInteger(actor.army.explorer_id) : null, plan.attackStamina);
  const goToPlace = useGoToFrontierPlace(realm);
  const army = useAttackerSummary(actor);
  const armyId = actor ? safeInteger(actor.army.explorer_id) : null;
  const inFlight = useInFlight("army", armyId)?.order;
  const refused = useFightRefusal(armyId, targetId(selected));

  const attackSite = () => {
    if (!attack || !account.account || armyId === null) return;
    const signer = account.account;
    void sendAttackOrder({
      armyId,
      targetId: targetId(selected),
      send: () => sendAttack(setup.systemCalls, signer, armyId, selected),
    });
  };

  const order = siteVerb({
    hasArmy: actor !== null,
    blocked: plan.blocked,
    inReach: plan.inReach,
    approach,
    stamina,
    attack: { stamina: plan.attackStamina, inFlight, refused, onAttack: attackSite },
  });
  const verb: SiteVerb | null = order ?? (mayOrder ? { kind: "pickArmy" } : null);

  return (
    <SiteCardView
      receipt={receipt}
      site={plan.kind}
      name={getStructureName(selected.structure, setup.store).name}
      beast={plan.beast && plan.guard ? { ...plan.beast, combatClass: plan.guard.type } : undefined}
      army={picked && army}
      besideArmy={(!picked && army) || undefined}
      guard={plan.guard === undefined ? undefined : (plan.guard?.count ?? null)}
      defenderCategory={plan.guard?.type}
      figures={troopFigures(setup.store, configManager.getActiveGameId())}
      fight={plan.fight}
      pay={sitePay(plan)}
      holdsOath={plan.holdsOath}
      opensPost={plan.opensPost}
      straggler={plan.straggler}
      boss={boss}
      verb={verb}
      watching={watching}
      duel={
        actor && stamina
          ? { ownId: safeInteger(actor.army.explorer_id), foeId: targetId(selected), stamina }
          : undefined
      }
      onRealm={() => {
        onClose();
        goToPlace(false);
      }}
      onClose={onClose}
    />
  );
};

const sendAttack = (
  systemCalls: GameClientSetup["systemCalls"],
  signer: NonNullable<ReturnType<typeof useGame>["account"]["account"]>,
  explorerId: number,
  target: AttackTarget,
) =>
  systemCalls.attack_explorer_vs_guard({
    signer,
    explorer_id: explorerId,
    structure_id: targetId(target),
  });

export const sendAttackOrder = async ({
  armyId,
  targetId: defenderId,
  send,
}: {
  armyId: number;
  targetId: number;
  send: () => Promise<object>;
}) => {
  let figures: ReturnType<typeof holdFightFigures> | undefined;
  try {
    await sendOnce("army", armyId, { order: "attack", target: defenderId }, () => {
      figures = holdFightFigures([armyId, defenderId]);
      fightIsSent();
      playUnitCommandSound("attack");
      return send();
    });
    figures?.chainSettled();
  } catch (error) {
    fightWasNotSent({
      armyId,
      targetId: defenderId,
      line: extractReadableErrorMessage(error, words.attackNotSent),
    });
    if (!figures) return;
    figures.letGo();
    toast.failed(error, words.attackNotSent);
  }
};

export const siteVerb = ({
  hasArmy,
  blocked,
  inReach,
  approach,
  stamina,
  attack,
}: {
  hasArmy: boolean;
  blocked?: SiteCardPlan["blocked"];
  inReach: boolean;
  approach: ArmyOrder | null;
  stamina: Cost | undefined;
  attack: Omit<Extract<SiteVerb, { kind: "attack" }>, "kind">;
}): SiteVerb | null => {
  if (hasArmy && attack.inFlight === "attack") return { kind: "attack", ...attack };
  if (blocked) return { kind: "blocked", reason: words.attackRefusal[blocked] };
  if (!hasArmy) return null;
  if (!inReach) {
    if (!approach) return { kind: "far" };
    return {
      kind: "move",
      prices: [
        { of: "stamina", amount: approach.stamina.cost },
        { of: "wheat", amount: approach.wheat.cost },
      ],
      onMove: () => requestOrderAt(approach.target),
    };
  }
  if (stamina && !isCovered(stamina)) return { kind: "short", stamina };
  return { kind: "attack", ...attack };
};

export const useSiteAttack = (actor: ReturnType<typeof useSelectedOwnArmy>): SiteAttack | null => {
  const timestamp = useCurrentDefaultTick();
  return actor && { army: actor.army, timestamp };
};

const sitePay = (plan: SiteCardPlan) => {
  return plan.payout
    ? { icon: resourceMeaning(plan.payout.resourceId), amount: plan.payout.amount, fits: plan.payout.fits }
    : null;
};

export const useAttackerSummary = (actor: ReturnType<typeof useSelectedOwnArmy>) => {
  const { setup } = useGame();
  const readArt = useCallback((store: NativeFactStore) => actor && readArmyMeaning(store, actor.army), [actor]);
  const art = useNativeSelection(TROOP_MEANING_MODELS, readArt);
  return actor && art && { art, ...attackerFigures(setup.store, actor.army) };
};

const attackerFigures = (store: NativeFactStore, army: NativeRows["ExplorerTroops"]) => ({
  troops: Number(army.troops.count / RESOURCE_PRECISION_BIGINT),
  category: army.troops.category,
  staminaCosts: armyStaminaCosts(store, army),
  staminaMax: StaminaManager.getMaxStamina(
    army.troops.category,
    army.troops.tier,
    resolveExplorerTroops(store, army, 0)?.staminaMax,
  ),
});
