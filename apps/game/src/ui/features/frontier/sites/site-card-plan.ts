import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { readArmyMeaning } from "../hud/dock-armies";
import {
  armyOaths,
  attacksToWin,
  configManager,
  forecastAttack,
  projectedFightOf,
  getBlockTimestamp,
  ResourceManager,
  hasCastleLimit,
  getDefendingGuards,
  oathAttackStamina,
  isCleanWin,
  isSupplyPost,
  oathSitePay,
  siteHoldsOath,
  siteKindOf,
  type AttackForecast,
  readStandingFrontierBeast,
  readStragglerWorth,
  type StragglerWorth,
  type AttackRefusal,
  type FrontierBeast,
  type SiteKind,
} from "@bibliothecadao/eternum";
import {
  readSiteReward,
  safeInteger,
  type DeepSiteView,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { resolveExplorerCombatTroops } from "@bibliothecadao/eternum/troop-stamina";
import {
  layerName,
  ResourcesIds,
  StructureType,
  type Troops,
  type TroopTier,
  type TroopType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";

import { attackTargetName } from "./site-marks";

/** An army about to attack a site, and the moment it would: everything the exchange depends on beyond the facts. */
export interface SiteAttack {
  army: NativeRows["ExplorerTroops"];
  timestamp: number;
}

/**
 * What Frontier's tile card shows of a site (wireframe 06), read from facts with no UI of its own: its kind and name
 * (a ruin by its beast), its guard as troops and tier (never strength), what clearing it pays, the attack's stamina, and the
 * attack the selected army would send now, wherever it stands. The guard's count is unknown until its slots arrive.
 */
export interface SiteCardPlan {
  name: string;
  beast?: FrontierBeast;
  guard: { type: TroopType; tier: TroopTier; count: number } | null | undefined;
  kind: SiteKind;

  ruinDepth?: string;

  payout: { resourceId: ResourcesIds; amount: number; fits: number } | null | undefined;
  attackStamina: number;
  /** Whether the selected army's troops reach the target from where they stand: Attack now, or Move first. */
  inReach: boolean;
  fight: SiteFight | undefined;
  blocked: AttackRefusal | undefined;
  holdsOath: boolean;
  opensPost: boolean;
  straggler: StragglerWorth | undefined;
}

export type SiteFight =
  | { refused: true }
  | { troopsLost: number; guardLeft: number; assumesRefill?: boolean; attacks?: number };

export const readSiteCard = (
  store: NativeFactStore,
  site: NativeRows["ExpeditionSite"],
  structure: NativeRows["Structure"],
  attack: SiteAttack | null,
): SiteCardPlan => {
  const guards = getDefendingGuards(structure, store, attack?.timestamp);
  const guard = guards?.[0];
  const kind = siteKindOf(structure.base.category);
  const baseReward = kind === "Ruin" ? null : readSiteReward(store, site).known?.reward;
  const planned = attack ? forecastFrom(store, attack, structure.entity_id) : undefined;
  const plan = planAttack(planned);
  const clean = clearsCleanly(planned?.forecast, guards?.length ?? 0);
  const reward = baseReward && attack ? attackerReward(store, attack, baseReward, clean) : baseReward;
  const beast = readStandingFrontierBeast(store, site.game_id, safeInteger(site.entity_id));
  return {
    name: beast?.name ?? attackTargetName(kind),
    beast,
    guard: guards === undefined ? undefined : guard ? troopsOf(guard.troops) : null,
    kind,
    ruinDepth:
      kind === "Ruin"
        ? layerName(Math.floor(site.row / store.require("SettlementRules", { game_id: site.game_id }).spacing) % 4)
        : undefined,
    payout: reward && fittingPayout(store, site.game_id, reward, attack),
    holdsOath: siteHoldsOath(store, site),
    opensPost: attack !== null && clearOpensPost(store, site, attack),
    straggler: readStragglerWorth(store, site),
    attackStamina: attackStaminaOf(store, attack),
    ...plan,
    fight: withAttacksToWin(plan.fight, attack && guards?.length === 1 ? attacksOf(store, attack, site) : undefined),
  };
};

const attacksOf = (store: NativeFactStore, { army, timestamp }: SiteAttack, site: NativeRows["ExpeditionSite"]) =>
  attacksToWin(store, { game_id: army.game_id, entity_id: army.explorer_id }, site, timestamp) ?? undefined;

const withAttacksToWin = (fight: SiteFight | undefined, attacks: number | undefined): SiteFight | undefined =>
  fight === undefined || "refused" in fight || attacks === undefined ? fight : { ...fight, attacks };

const clearOpensPost = (store: NativeFactStore, site: NativeRows["ExpeditionSite"], { army, timestamp }: SiteAttack) =>
  isSupplyPost(
    store,
    { ...site, clear: { explorer_id: army.explorer_id, home_id: army.owner, reward: null } },
    army.owner,
    timestamp,
  );

const attackStaminaOf = (store: NativeFactStore, attack: SiteAttack | null): number => {
  const base = configManager.getCombatRules().stamina.stamina_attack_req;
  return attack ? oathAttackStamina(armyOaths(store, attack.army), base) : base;
};

const attackerReward = (
  store: NativeFactStore,
  attack: SiteAttack,
  reward: { resourceType: ResourcesIds; amount: bigint },
  clean: boolean,
) => {
  return { ...reward, amount: oathSitePay(armyOaths(store, attack.army), reward.amount, clean) };
};

type ArmyAttackPlan = Pick<SiteCardPlan, "guard" | "attackStamina" | "inReach" | "fight" | "blocked">;

export const readArmyCard = (
  store: NativeFactStore,
  army: NativeRows["ExplorerTroops"],
  attack: SiteAttack | null,
): ArmyAttackPlan => {
  const troops = resolveExplorerCombatTroops(store, army, attack?.timestamp ?? getBlockTimestamp().currentDefaultTick);
  return {
    guard: troops === undefined ? undefined : troops.count > 0n ? troopsOf(troops) : null,
    attackStamina: attackStaminaOf(store, attack),
    ...planAttack(attack ? forecastFrom(store, attack, army.explorer_id) : undefined),
  };
};

export interface DeepSiteFight {
  army: number;
  defender: number;
  attackerTroops: Pick<Troops, "category" | "tier">;
  attackerArt: IconMeaning;
  defenderTroops: Pick<Troops, "category" | "tier">;
  result: SiteFight | undefined;
}

/** One Deep attack faces the highest living guard army, or the site's beast. */
export function readDeepSiteFight(
  store: NativeFactStore,
  site: DeepSiteView,
  attack: SiteAttack,
): DeepSiteFight | undefined {
  const { forecast } = forecastFrom(store, attack, site.id);
  if (!forecast) return undefined;
  const sides = forecast.sides;
  if (!sides?.defender) return undefined;
  return {
    army: Number(sides.attacker.troops.count / RESOURCE_PRECISION_BIGINT),
    defender: Number(sides.defender.troops.count / RESOURCE_PRECISION_BIGINT),
    attackerTroops: { category: sides.attacker.troops.category, tier: sides.attacker.troops.tier },
    attackerArt: readArmyMeaning(store, attack.army),
    defenderTroops: { category: sides.defender.troops.category, tier: sides.defender.troops.tier },
    result: siteFight(forecast),
  };
}

/** A capped reward fits only the room left after the home's accrued production settles. */
const fittingPayout = (
  store: NativeFactStore,
  gameId: number,
  reward: { resourceType: ResourcesIds; amount: bigint },
  attack: SiteAttack | null,
): SiteCardPlan["payout"] => {
  const raw = Number(reward.amount) / Number(RESOURCE_PRECISION_BIGINT);
  if (!hasCastleLimit(reward.resourceType)) return { resourceId: reward.resourceType, amount: raw, fits: raw };
  const actor = store.subscriptionScope().known?.actor;
  const home =
    attack?.army.owner ??
    (actor === undefined
      ? undefined
      : [...store.inGame("Structure", gameId)].find(
          (row) => row.owner === BigInt(actor) && row.base.category === StructureType.Realm,
        )?.entity_id);
  if (home === undefined) return undefined;
  const manager = new ResourceManager(store, safeInteger(home), gameId);
  const held = manager.balanceWithProduction(
    attack?.timestamp ?? getBlockTimestamp().currentDefaultTick,
    reward.resourceType,
  );
  if (!held) return undefined;
  const limit = manager.storeLimit(reward.resourceType);
  if (limit === undefined) return { resourceId: reward.resourceType, amount: raw, fits: raw };
  const fits = Math.min(raw, Math.max(0, (Number(limit) - held.balance) / Number(RESOURCE_PRECISION_BIGINT)));
  return { resourceId: reward.resourceType, amount: raw, fits };
};

const troopsOf = (troops: Pick<Troops, "category" | "tier" | "count">) => ({
  type: troops.category as TroopType,
  tier: troops.tier as TroopTier,
  count: Number(troops.count / RESOURCE_PRECISION_BIGINT),
});

const planAttack = (
  planned: ReturnType<typeof forecastFrom> | undefined,
): Pick<SiteCardPlan, "inReach" | "fight" | "blocked"> => {
  if (!planned) return { inReach: false, fight: undefined, blocked: undefined };
  const { inReach, forecast } = planned;
  const refusal = forecast?.outcome === "refused" ? forecast.refusal : undefined;
  return {
    inReach,
    fight: siteFight(forecast),
    blocked: refusal === undefined || refusal === "insufficient-stamina" ? undefined : refusal,
  };
};

const forecastFrom = (store: NativeFactStore, attack: SiteAttack, targetId: bigint) => {
  const key = (entity_id: bigint) => ({ game_id: attack.army.game_id, entity_id });
  const forecastAt = (besideTarget: boolean) =>
    forecastAttack(store, key(attack.army.explorer_id), key(targetId), attack.timestamp, { besideTarget });
  const now = forecastAt(false);
  const inReach = !(now?.outcome === "refused" && now.refusal === "out-of-range");
  return { inReach, forecast: inReach ? now : forecastAt(true) };
};

const clearsCleanly = (forecast: AttackForecast | undefined, guardsLeft: number): boolean => {
  const exchange = projectedFightOf(forecast)?.exchange;
  return (
    exchange !== undefined &&
    guardsLeft <= 1 &&
    exchange.defender.count === 0n &&
    isCleanWin(exchange.attacker.count + exchange.attackerLoss, exchange.attacker.count)
  );
};

const siteFight = (forecast: AttackForecast | undefined): SiteFight | undefined => {
  const projected = projectedFightOf(forecast);
  if (projected) {
    return {
      troopsLost: Number(projected.exchange.attackerLoss / RESOURCE_PRECISION_BIGINT),
      guardLeft: Number(projected.exchange.defender.count / RESOURCE_PRECISION_BIGINT),
      ...(projected.assumesRefill ? { assumesRefill: true } : {}),
    };
  }
  return forecast?.outcome === "refused" && forecast.sides?.defender ? { refused: true } : undefined;
};
