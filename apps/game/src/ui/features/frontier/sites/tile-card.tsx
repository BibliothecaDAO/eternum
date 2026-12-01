import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { playUnitCommandSound } from "@/audio/unit-command-audio";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts, useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useWorldSpatialTiles } from "@/hooks/use-world-spatial-tiles";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { toast } from "@/ui/features/event-feed/notify";

import { extractReadableErrorMessage } from "@/utils/error-message";
import { ATTACK_FORECAST_MODELS, configManager, DEEP_PAYOUT_MODELS, getStructureName } from "@bibliothecadao/eternum";
import { ATTACK_REFUSAL_WORDS } from "@/ui/design-system/kit/words";
import {
  safeInteger,
  type GameClientSetup,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import type { TileSpatialRenderable } from "@bibliothecadao/eternum/game-sync";
import { RESOURCE_PRECISION } from "@bibliothecadao/types";
import { useEffect, useMemo, type ReactNode } from "react";
import { reachMoments } from "../opening/opening-store";

import { useFrontierRealm, useGoToFrontierPlace } from "../frontier-home";
import { armyStaminaCosts, troopFigures } from "../deploy/troop-figures";
import { type ArmyOrder, type Cost, isCovered, useArmyStamina, useOrderAt } from "../hud/army-order";
import { armyArt } from "../hud/dock-armies";
import { useApproachTile } from "./approach";
import { fightIsSent, fightWasNotSent, useFightRefusal } from "./fight-refusal";
import { fightConfirmed, holdFightResults, releaseFightResults } from "./fight-playback";
import { useSelectedOwnArmy } from "./selected-army";
import { readSiteCard, type SiteAttack, type SiteCardPlan } from "./site-card-plan";
import { SiteCardView, type SiteVerb } from "./site-card-view";
import { usePickEffectBase } from "../pick-effect-text";
import { useRuinRelicChoice } from "../relics/ruin-relic-choice";
import { RelicOutcomeNote, RelicPay } from "../relics/relic-replacement";

const SITE_MODELS = [
  ...ATTACK_FORECAST_MODELS,
  ...DEEP_PAYOUT_MODELS,
  "ExpeditionSite",
  "ExpeditionDiscovery",
  "GameRelease",
  "Structure",
  "TileOccupancy",
  "ResourceBalance",
  "ResourceProduction",
  "RealmKnowledge",
] as const;

/** The resources a clear pays home, by the icon the card draws them with. */

type AttackTarget = {
  kind: "site";
  site: NativeRows["ExpeditionSite"];
  structure: NativeRows["Structure"];
  tile: TileSpatialRenderable;
};

export const useSelectedTarget = (): AttackTarget | null => {
  const { setup } = useGame();
  const { isMapView } = useQuery();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const hexes = useMemo(() => (selectedHex ? [selectedHex] : []), [selectedHex]);
  const [tile] = useWorldSpatialTiles(hexes);
  useNativeRevision(SITE_MODELS);
  if (!isMapView || !tile || !tile.occupierIsStructure) return null;
  return standingSite(setup.store, tile);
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
  receipt?: ReactNode;
}) => {
  const { setup, account } = useGame();
  const actor = useSelectedOwnArmy();
  const attack = useSiteAttack(actor);
  const facts = useNativeFacts(SITE_MODELS);
  const siteTile = selected.tile.hexCoords;
  const plan = useMemo(
    () => readSiteCard(facts.store, selected.site, selected.structure, attack),
    [attack, facts, selected],
  );
  // Finding a guard opens the fight preview's line; the account keeps it, so a guard met once is never met afresh.
  const metGuard = plan.guard !== undefined;
  useEffect(() => {
    if (metGuard) void reachMoments(["guard"]);
  }, [metGuard]);
  const approach = useOrderAt(useApproachTile(siteTile, actor !== null && !plan.inReach));
  const stamina = useArmyStamina(actor ? safeInteger(actor.army.explorer_id) : null, plan.attackStamina);
  const realm = useFrontierRealm();
  const goToPlace = useGoToFrontierPlace(realm);
  const armyId = actor ? safeInteger(actor.army.explorer_id) : null;
  const inFlight = useInFlight("army", armyId)?.order;
  const refused = useFightRefusal(armyId, targetId(selected));
  const relics = useRuinRelicChoice(selected.site, armyId);
  const pickBase = usePickEffectBase(armyId)();
  const relic = relics && "relic" in relics.state ? relics.state.relic : undefined;
  const relicSecondsPerRank = setup.store.get("SliceRules", {
    game_id: configManager.getActiveGameId(),
  })?.relic_seconds_per_rank;

  const attackSite = () => {
    if (!attack || !account.account || armyId === null) return;
    const signer = account.account;
    void sendAttackOrder({
      armyId,
      targetId: targetId(selected),
      beforeSend: () => relics?.ensureReady(),
      send: () => sendAttack(setup.systemCalls, signer, armyId, selected),
    });
  };

  const verb: SiteVerb | null = siteVerb({
    hasArmy: actor !== null,
    blocked: plan.blocked,
    hold: relics?.hold,
    inReach: plan.inReach,
    approach,
    stamina,
    attack: { stamina: plan.attackStamina, inFlight, refused, onAttack: attackSite },
  });

  return (
    <SiteCardView
      receipt={receipt}
      site={plan.kind}
      name={getStructureName(selected.structure, setup.store).name}
      beast={plan.beast && plan.guard ? { ...plan.beast, combatClass: plan.guard.type } : undefined}
      army={actor && attackerSummaryOf(setup.store, actor.army)}
      guard={plan.guard === undefined ? undefined : (plan.guard?.count ?? null)}
      defenderCategory={plan.guard?.type}
      figures={troopFigures(setup.store, configManager.getActiveGameId())}
      fight={plan.fight}
      pay={sitePay(plan)}
      holdsOath={plan.holdsOath}
      opensPost={plan.opensPost}
      relic={
        relic && (
          <RelicPay
            relic={relic}
            pickBase={pickBase}
            secondsPerRank={relicSecondsPerRank}
            carriedUnused={relics?.state.kind === "outcome" && relics.state.outcome === "ReplacedActive"}
          />
        )
      }
      cache={relics?.state.kind === "cache" ? relics.state.fragments : undefined}
      replacement={
        relics?.state.kind === "outcome" && (
          <RelicOutcomeNote
            relic={relics.state.relic}
            outcome={relics.state.outcome}
            previousRank={relics.state.previousRank}
            resultRank={relics.state.resultRank}
            secondsLeft={relics.state.secondsLeft}
            secondsPerRank={relicSecondsPerRank}
          />
        )
      }
      verb={verb}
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
  beforeSend,
  send,
}: {
  armyId: number;
  targetId: number;
  beforeSend?: () => void;
  send: () => Promise<object>;
}) => {
  let sent = false;
  try {
    beforeSend?.();
    await sendOnce("army", armyId, { order: "attack" }, () => {
      sent = true;
      fightIsSent();
      holdFightResults(armyId);
      playUnitCommandSound("attack");
      return send();
    });
    fightConfirmed(armyId);
  } catch (error) {
    releaseFightResults(armyId);
    fightWasNotSent({
      armyId,
      targetId: defenderId,
      line: extractReadableErrorMessage(error, ATTACK_NOT_SENT),
    });
    if (sent) toast.failed(error, ATTACK_NOT_SENT);
  }
};

export const siteVerb = ({
  hasArmy,
  blocked,
  hold,
  inReach,
  approach,
  stamina,
  attack,
}: {
  hasArmy: boolean;
  blocked?: SiteCardPlan["blocked"];
  hold?: string | null;
  inReach: boolean;
  approach: ArmyOrder | null;
  stamina: Cost | undefined;
  attack: Omit<Extract<SiteVerb, { kind: "attack" }>, "kind">;
}): SiteVerb | null => {
  if (hasArmy && attack.inFlight === "attack") return { kind: "attack", ...attack };
  if (blocked) return { kind: "blocked", reason: ATTACK_REFUSAL_WORDS[blocked] };
  if (!hasArmy) return null;
  if (hold) return { kind: "blocked", reason: hold };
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

const ATTACK_NOT_SENT = "The attack could not be sent.";

export const attackerSummaryOf = (store: NativeFactStore, army: NativeRows["ExplorerTroops"]) => ({
  art: armyArt(army.troops),
  troops: Number(army.troops.count / BigInt(RESOURCE_PRECISION)),
  category: army.troops.category,
  staminaCosts: armyStaminaCosts(store, army),
});
