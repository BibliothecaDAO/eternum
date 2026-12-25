import { exploreStaminaOf } from "@/lib/army-stamina/explore-stamina";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import {
  computeExploreFoodCosts,
  configManager,
  type GameActions,
  getBalance,
  canPayTroopRaise,
  readTroopRaiseCost,
  researchLevel,
} from "@bibliothecadao/eternum";
import {
  nativeResearchConstants as research,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { musterStamina, type TroopSlot, troopSlots } from "@bibliothecadao/eternum/troop-stamina";
import {
  type Direction,
  formatExact,
  RESOURCE_PRECISION,
  ResourcesIds,
  TickIds,
  TROOP_TIERS,
  TROOP_TYPES,
  type TroopTier,
  type TroopType,
  RESOURCE_PRECISION_BIGINT,
  getTroopResourceId,
} from "@bibliothecadao/types";
import { FRONTIER_TROOPS } from "../stores";

/**
 * An open army slot and the stamina a new army starts on in it (the owner, 20 October 2026: "stamina is slot tied"):
 * full at its own maximum when the slot is fresh today, else the bar the slot's last army left, recovering since.
 * Its army's number is the slot's, counted from one, as the dock and the map plate number armies.
 */
export interface SlotStart {
  slot: number;
  number: number;
  /** Whether the slot's bar was left by an army today; a fresh slot starts full. */
  inherited: boolean;
  oaths: number;
  /** The bar the army starts on, under the game's rules; unknown while the troops it would take are. */
  start: StaminaBar | undefined;
}

const startingStamina = (slot: Pick<SlotStart, "start">) => slot.start?.current ?? -Infinity;

export const openSlotsByStamina = <Slot extends Pick<SlotStart, "slot" | "start">>(open: readonly Slot[]): Slot[] =>
  open.toSorted((left, right) => startingStamina(right) - startingStamina(left) || left.slot - right.slot);

export const bestOpenSlot = <Slot extends Pick<SlotStart, "slot" | "start">>(open: readonly Slot[]): Slot | undefined =>
  openSlotsByStamina(open)[0];

interface DeployTroopChoice {
  type: TroopType;
  tier: TroopTier;
  atHome: number;
  cap: number;
  raise: TroopRaise;
}

/**
 * What Deploy needs, read from facts with no UI of its own: the open slots and the bar each would start an army on,
 * the available troop stocks and what raising the selected kind costs.
 */
interface DeployPlan {
  choices: DeployTroopChoice[];
  open: SlotStart[];
  atCap: boolean;

  /** The troops at home the next army draws from; null when the realm holds none. */
  troops: DeployTroopChoice | null;
  /** What raising the troops at home costs; null when the realm holds none. */
  raise: TroopRaise | null;
}

/**
 * What raising troops costs a realm, a new army's or an army's beside it, priced as the contract's raise_troops prices
 * the whole batch (readTroopRaiseCost): Rations' cut counted on the batch, never one troop's price rounded and
 * multiplied.
 */
export interface TroopRaise {
  /** The wheat the realm holds, exact. */
  wheat: number;
  /** The wheat a batch of `count` troops costs, exact. */
  wheatFor: (count: number) => number;
  wheatToGo: (count: number, march: March) => number;
  paysFor: (march: March) => number;
}

export interface March {
  alongside: number;
  reveals: number;
}

export const marchOn = (bar: StaminaBar, alongside: number): March => ({
  alongside,
  reveals: Math.floor(bar.current / bar.perExplore),
});

/**
 * The realm's deploy today; unknown while any slot, troop or wheat balance, or the realm's research, is. Troops at home
 * come from the current stock, including settled production, rounded down to whole troops.
 */
export const readDeployPlan = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  clock: { now: number; defaultTick: number },
  selected?: TroopType,
): DeployPlan | undefined => {
  const { defaultTick } = clock;
  const staminaLevel = researchLevel(store, realm.game_id, realm.entity_id, research.STAMINA_RESEARCH);
  if (staminaLevel === undefined) return undefined;
  const stocks = readTroopsAtHome(store, realm, clock);
  if (stocks === undefined) return undefined;
  const choices: DeployTroopChoice[] = [];
  for (const stock of stocks) {
    const raise = readTroopRaise(store, realm, stock, Math.min(stock.atHome, stock.cap), defaultTick);
    if (raise === undefined) return undefined;
    choices.push({ ...stock, raise });
  }
  const troops = (selected ? choices.find(({ type }) => type === selected) : choices[0]) ?? null;
  const slots = troopSlots(store, realm, troops?.type ?? TROOP_TYPES[0]!, defaultTick);
  if (!slots) return undefined;
  const open = slots.filter((slot) => slot.explorerId === 0n);
  const raise = troops?.raise ?? null;
  const starts = open.map((slot) => {
    const perExplore = troops ? exploreStaminaOf(store, realm.game_id, troops.type, slot.oaths ?? 0) : 0;
    return slotStart(slot, troops, staminaLevel, clock.defaultTick, perExplore);
  });
  return { open: openSlotsByStamina(starts), atCap: open.length === 0, troops, raise, choices };
};

/** One open slot's start, through the core's one rule for it (musterStamina), on the dock's clock. */
const slotStart = (
  slot: TroopSlot,
  troops: DeployPlan["troops"],
  staminaLevel: number,
  timestamp: number,
  perExplore: number,
): SlotStart => {
  const bar =
    troops &&
    musterStamina(
      slot,
      { category: troops.type, tier: troops.tier },
      timestamp,
      configManager.getTroopStaminaRules(),
      staminaLevel,
      Number(configManager.getTick(TickIds.Armies)),
    );
  return {
    slot: slot.slot,
    number: slot.slot + 1,
    inherited: slot.bar !== "full",
    oaths: slot.oaths ?? 0,
    start: bar ? { current: bar.amount, max: bar.max, perExplore } : undefined,
  };
};

/**
 * The troop stocks at home, with the castle's cap
 * on one army. Undefined while unknown.
 */
const readTroopsAtHome = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  clock: { now: number; defaultTick: number },
): { type: TroopType; tier: TroopTier; atHome: number; cap: number }[] | undefined => {
  const choices: { type: TroopType; tier: TroopTier; atHome: number; cap: number }[] = [];
  for (const tier of TROOP_TIERS)
    for (const type of FRONTIER_TROOPS) {
      const stock = getBalance(
        safeInteger(realm.entity_id),
        getTroopResourceId(type, tier),
        clock.defaultTick,
        store,
      ).balance;
      if (stock === undefined) return undefined;
      const atHome = Math.floor(stock / RESOURCE_PRECISION);
      if (atHome > 0) choices.push({ type, tier, atHome, cap: configManager.getMaxArmySize(realm.base.level, tier) });
    }
  return choices;
};

/** What raising up to `most` troops of a kind costs the realm today; unknown while a balance it pays from is. */
export const readTroopRaise = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  troops: { type: TroopType; tier: TroopTier },
  most: number,
  defaultTick: number,
): TroopRaise | undefined => {
  const realmId = safeInteger(realm.entity_id);
  const troop = getTroopResourceId(troops.type, troops.tier);
  const priceOf = (count: number) => readTroopRaiseCost(store, realm.game_id, realmId, troop, count, defaultTick);
  const wheat = getBalance(realmId, ResourcesIds.Wheat, defaultTick, store).balance;
  if (wheat === undefined || priceOf(0) === undefined) return undefined;
  const wheatOf = (count: number) => priceOf(count)?.find(({ resource }) => resource === ResourcesIds.Wheat)?.amount;
  const toGo = (count: number, march: March) =>
    (wheatOf(count) ?? 0n) + marchWheat(troops.type, march.alongside + count, march.reveals);
  return {
    wheat: Number(wheat) / RESOURCE_PRECISION,
    wheatFor: (count) => Number(wheatOf(count) ?? 0n) / RESOURCE_PRECISION,
    wheatToGo: (count, march) => Number(toGo(count, march)) / RESOURCE_PRECISION,
    paysFor: (march) =>
      mostThatPays(
        most,
        (count) => canPayTroopRaise(priceOf(count)) && toGo(count, march) <= BigInt(Math.floor(wheat)),
      ),
  };
};

const marchWheat = (category: TroopType, troops: number, reveals: number): bigint => {
  const perReveal = computeExploreFoodCosts({ category, count: BigInt(troops) * RESOURCE_PRECISION_BIGINT });
  return BigInt(Math.round(perReveal.wheatPayAmount * reveals * RESOURCE_PRECISION));
};

/** The largest count from 0 to `most` that `pays`, which pays for every count below one it pays for. */
const mostThatPays = (most: number, pays: (count: number) => boolean): number => {
  let [low, high] = [0, Math.max(0, most)];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (pays(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
};

export interface TroopRange {
  troopsMax: number;
  wheatMax: number;
  max: number;
  kept?: MarchWheat;
}

interface MarchWheat {
  wheat: number;
  explores: number;
}

/** The most one army can take: the troops at home, the castle's cap and the wheat, whichever runs out first. */
export const deployRange = (plan: DeployPlan, march: March | undefined): TroopRange =>
  plan.troops && plan.raise && march
    ? troopRange(Math.min(plan.troops.atHome, plan.troops.cap), plan.raise, march)
    : { troopsMax: 0, wheatMax: 0, max: 0 };

const STANDING: March = { alongside: 0, reveals: 0 };

export const troopRange = (troopsMax: number, raise: TroopRaise, march: March): TroopRange => {
  const wheatMax = Math.min(troopsMax, raise.paysFor(STANDING));
  const max = Math.min(wheatMax, raise.paysFor(march));
  return max < wheatMax
    ? { troopsMax, wheatMax, max, kept: wheatKept(raise, march, max) }
    : { troopsMax, wheatMax, max };
};

const wheatKept = (raise: TroopRaise, march: March, count: number): MarchWheat => ({
  wheat: Math.ceil(raise.wheatToGo(count, march) - raise.wheatFor(count)),
  explores: march.reveals,
});

/**
 * Where the wheat is what stops the count: the count is at the most and the wheat pays for fewer troops than would go
 * without it. Then the troops it pays for, of how many; else none, and the sheet names no wheat (owner, 1 November: "I
 * should only see the wheat warning when I deploy the max, not at 0"). A count of 0 is at the most only where the wheat
 * pays for no troop, the one 0 the wheat explains (owner, the same day).
 */
export const wheatStopsAt = (
  range: TroopRange,
  count: number,
): { troops: number; of: number; kept?: MarchWheat } | undefined =>
  (count === range.max || count === range.wheatMax) && count < range.troopsMax
    ? { troops: count, of: range.troopsMax, ...(count === range.max && range.kept && { kept: range.kept }) }
    : undefined;

export const wheatStopLine = ({ troops, of, kept }: NonNullable<ReturnType<typeof wheatStopsAt>>) =>
  kept && kept.explores > 0
    ? words.maxKeepsWheat(formatExact(kept.wheat), kept.explores)
    : words.wheatForOnly(formatExact(troops), formatExact(of));

/** The army a count makes: the whole troops that go and what they cost in wheat. */
export const previewDeploy = (
  plan: DeployPlan,
  march: March | undefined,
  count: number,
): { count: number; wheatCost: number; wheat: WheatChange | undefined } => {
  const whole = Math.max(0, Math.min(Math.floor(count), deployRange(plan, march).wheatMax));
  const { raise } = plan;
  return { count: whole, wheatCost: raise?.wheatFor(whole) ?? 0, wheat: raise ? wheatChange(raise, whole) : undefined };
};

export interface WheatChange {
  now: number;
  after: number;
  paysNextTile: boolean;
}

const NEXT_TILE: March = { alongside: 0, reveals: 1 };

const wheatChange = (raise: TroopRaise, count: number): WheatChange => ({
  now: Math.floor(raise.wheat),
  after: Math.floor(raise.wheat - raise.wheatFor(count)),
  paysNextTile: raise.wheatToGo(count, NEXT_TILE) <= raise.wheat,
});

/**
 * The tile the army deploys onto: the one the player picked while it stays open, else the first open tile of the
 * ring; none while no tile is known to be open.
 */
export const deployDirection = (
  ring: readonly { direction: Direction; open: boolean }[],
  picked: Direction | null,
): Direction | null =>
  ring.find((tile) => tile.open && tile.direction === picked)?.direction ??
  ring.find((tile) => tile.open)?.direction ??
  null;

/** The Deploy command: this many troops at home, stepping out where the realm has room. */
export const deployArmy = (
  actions: Pick<GameActions, "createExplorerArmy">,
  realm: NativeRows["Structure"],
  troops: NonNullable<DeployPlan["troops"]>,
  count: number,
  direction: Direction,
  slot: number,
) =>
  actions.createExplorerArmy({
    structureId: safeInteger(realm.entity_id),
    troopType: troops.type,
    troopTier: troops.tier,
    troopCount: count,
    spawnDirection: direction,
    slot,
  });
