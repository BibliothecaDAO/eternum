import { asRanked, formatCharge, type RankedWords } from "@bibliothecadao/types";
import { computeEffectiveStaminaCost } from "@/lib/army-stamina/path-cost";
import { type Reason, reasonLine, type Wait } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { type MapSiteKind, mapSite, siteGainLine } from "../sites/map-site-plan";
import {
  type ActionPath,
  ActionPaths,
  ActionType,
  computeExploreFoodCosts,
  computeTravelFoodCosts,
  type OrderRefusal,
} from "@bibliothecadao/eternum";
import type { AmbushingFoes } from "@bibliothecadao/eternum/expeditions";
import type { Troops } from "@bibliothecadao/types";

type TileOrder = {
  path: ActionPath[] | undefined;
  /** What an explore costs in stamina where its path names none (the game's explore cost). */
  exploreStamina: number;
  /** The food the order burns from the army's realm (orderFood). */
  food: OrderFood;
  guardGrowth?: number;
  ambush?: AmbushingFoes;
  /** Whether the tile has been revealed. */
  explored: boolean;
  /** Why the planner gave the selected army no order here (ActionPaths.getRefusals). */
  refusal: OrderRefusal | undefined;
  short: Short | undefined;
  site?: { kind: MapSiteKind; gain: number | undefined; stamina: { current: number; max: number } | undefined };
  /** The selection is the player's realm, not an army: its Help raises troops into the army beside it. */
  byRealm: boolean;
};

export type OrderTip = {
  /** The right-click's order ("Explore"), or why there is none, or with neither, what a site gives ("[III] +1"). */
  line: RankedWords | string;
  /**
   * What the order costs, exactly as it is charged ("30 stamina · 100 wheat"), or for a site's Use, which costs
   * nothing, what it gives ("[III] +1"); none for a refusal or a crate.
   */
  cost: RankedWords | string | null;
  warning?: string;
};

/**
 * What a right-click on a tile does for the selected army, before any click: the order, and under it one compact line
 * of what it costs from the order's own cost rules (owner, sheet round 5: no gesture, no description, no payoff; a
 * crate is its action alone, as is a spire's entry, priced on its card); or, where the rules give no order, the reason
 * the planner recorded. The map's highlight colours mean the army's orders and nothing else; this line is their legend.
 */
export const orderTip = (order: TileOrder): OrderTip | null => {
  const ordered = orderOf(order);
  if (ordered) return ordered;

  const reward = order.site ? siteGainLine(order.site.kind, order.site.gain, order.site.stamina) : null;
  const refused = refusalLine(order);
  return refused === null ? (reward ? { line: reward, cost: null } : null) : { line: refused, cost: reward };
};

const ORDERS: Partial<Record<ActionType, string>> = {
  [ActionType.Explore]: words.explore,
  [ActionType.Move]: words.move,
  [ActionType.Attack]: words.attack,
  [ActionType.Help]: words.transferTroops.title,
  [ActionType.EnterDepth]: words.spire.order,
  [ActionType.UseSite]: words.use,
};

const orderOf = ({ path, exploreStamina, food, guardGrowth, ambush, site, byRealm }: TileOrder): OrderTip | null => {
  const actionType = path && path.length >= 2 ? ActionPaths.getActionType(path) : undefined;
  // The realm's Help is a reinforcement, priced on its sheet.
  if (path && byRealm && actionType === ActionType.Help) return { line: words.reinforce.verb, cost: null };
  const line = actionType === undefined ? undefined : ORDERS[actionType];
  if (!path || line === undefined) return null;
  if (actionType === ActionType.EnterDepth) return { line, cost: null };
  if (actionType === ActionType.UseSite)
    return site
      ? { line: words.siteUse.verb(mapSite(site.kind).name), cost: siteGainLine(site.kind, site.gain, site.stamina) }
      : { line, cost: null };
  const stamina = computeEffectiveStaminaCost(path.slice(1), actionType, exploreStamina);
  const pieces = [
    ...(stamina > 0 ? [`${formatCharge(stamina)} ${words.stamina}`] : []),
    ...(food.wheat > 0 ? [`${formatCharge(food.wheat)} wheat`] : []),
    ...(food.fish > 0 ? [`${formatCharge(food.fish)} fish`] : []),
    ...(actionType === ActionType.Explore && guardGrowth ? [words.guardsLarger(guardGrowth)] : []),
  ];
  return {
    line,
    cost: pieces.length > 0 ? joinPieces(pieces) : null,
    warning: actionType === ActionType.Explore && ambush ? words.ambush[ambush] : undefined,
  };
};

/** An order's pieces in one line, " · " between them: plain words, or ranked words where a rank is among them. */
const joinPieces = (pieces: readonly (RankedWords | string)[]): RankedWords | string =>
  pieces.every((piece) => typeof piece === "string")
    ? pieces.join(" · ")
    : pieces.flatMap((piece, index) => [...(index > 0 ? [" · "] : []), ...asRanked(piece)]);

export const refusedOrderVerb = ({
  holds,
  explored,
}: {
  holds: "friend" | "target" | null;
  explored: boolean;
}): string => {
  if (holds === "friend") return ORDERS[ActionType.Help]!;
  if (holds === "target") return words.attack;
  return explored ? words.move : words.explore;
};

/**
 * Why no order leads here, as the planner recorded it; a fogged tile it said nothing of is only unexplored, and a
 * revealed one it said nothing of has nothing to say.
 */
const refusalLine = ({ refusal, short, explored, site }: TileOrder): string | null => {
  if (refusal?.reason === "too-far" && site) return words.siteUse.moveBeside;
  if (refusal) return reasonLine(orderRefusalReason(refusal, short));
  return explored ? null : words.unexplored;
};

export type Short = { held: number | undefined; wait: Wait | undefined };

export const orderRefusalReason = (refusal: OrderRefusal, short?: Short): Reason => {
  if (refusal.reason === "stamina" || refusal.reason === "food")
    return {
      kind: "short",
      of: refusal.reason === "stamina" ? "stamina" : refusal.of,
      held: short?.held,
      need: refusal.need,
      wait: short?.wait,
    };
  return { kind: "failed", line: words.orderRefusal[refusal.reason] };
};

/** The wheat and fish an order burns from its army's realm. */
type OrderFood = { wheat: number; fish: number };

/**
 * The food an order burns from its army's realm, as the chain charges it: an explore's, or a move's for each step it
 * takes. Nothing for any other order.
 */
export const orderFood = (path: ActionPath[] | undefined, troops: Pick<Troops, "category" | "count">): OrderFood => {
  const actionType = path ? ActionPaths.getActionType(path) : undefined;
  if (actionType === ActionType.Explore) return foodFor(computeExploreFoodCosts(troops), 1);
  if (actionType === ActionType.Move) return foodFor(computeTravelFoodCosts(troops), path!.length - 1);
  return { wheat: 0, fish: 0 };
};

const foodFor = (cost: { wheatPayAmount: number; fishPayAmount: number }, steps: number): OrderFood => ({
  wheat: Math.abs(cost.wheatPayAmount * steps),
  fish: Math.abs(cost.fishPayAmount * steps),
});
