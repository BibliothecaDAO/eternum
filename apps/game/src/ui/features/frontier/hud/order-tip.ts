import { asRanked, formatCharge, type RankedWords } from "@bibliothecadao/types";
import { computeEffectiveStaminaCost } from "@/lib/army-stamina/path-cost";
import { type Reason, reasonLine } from "@/ui/design-system/kit/reasons";
import {
  ATTACK,
  ORDER_REFUSAL_WORDS,
  EXPLORE,
  MOVE,
  REINFORCE,
  SPIRE_WORDS,
  STAMINA,
  TRANSFER_TROOPS,
  SITE_USE_WORDS,
  UNEXPLORED,
  USE,
} from "@/ui/design-system/kit/words";
import { type MapSiteKind, mapSite, siteGainLine } from "../sites/map-site-plan";
import {
  type ActionPath,
  ActionPaths,
  ActionType,
  computeExploreFoodCosts,
  computeTravelFoodCosts,
  type OrderRefusal,
} from "@bibliothecadao/eternum";
import type { Troops } from "@bibliothecadao/types";

type TileOrder = {
  path: ActionPath[] | undefined;
  /** What an explore costs in stamina where its path names none (the game's explore cost). */
  exploreStamina: number;
  /** The food the order burns from the army's realm (orderFood). */
  food: OrderFood;
  /** Whether the tile has been revealed. */
  explored: boolean;
  /** Why the planner gave the selected army no order here (ActionPaths.getRefusals). */
  refusal: OrderRefusal | undefined;
  /** Seconds until the army holds a refused stamina need; undefined when that is unknown. */
  staminaWait: number | undefined;
  /** The stamina the army holds now, for a refused stamina need; undefined when that is unknown. */
  staminaHeld: number | undefined;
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
  [ActionType.Explore]: EXPLORE,
  [ActionType.Move]: MOVE,
  [ActionType.Attack]: ATTACK,
  [ActionType.Help]: TRANSFER_TROOPS.title,
  [ActionType.SpireTravel]: "Enter the Spire",
  [ActionType.EnterDepth]: SPIRE_WORDS.order,
  [ActionType.UseSite]: USE,
};

const orderOf = ({ path, exploreStamina, food, site, byRealm }: TileOrder): OrderTip | null => {
  const actionType = path && path.length >= 2 ? ActionPaths.getActionType(path) : undefined;
  // The realm's Help is a reinforcement, priced on its sheet.
  if (path && byRealm && actionType === ActionType.Help) return { line: REINFORCE.verb, cost: null };
  const line = actionType === undefined ? undefined : ORDERS[actionType];
  if (!path || line === undefined) return null;
  if (actionType === ActionType.EnterDepth) return { line, cost: null };
  if (actionType === ActionType.UseSite)
    return site
      ? { line: SITE_USE_WORDS.verb(mapSite(site.kind).name), cost: siteGainLine(site.kind, site.gain, site.stamina) }
      : { line, cost: null };
  const stamina = computeEffectiveStaminaCost(path.slice(1), actionType, exploreStamina);
  const pieces = [
    ...(stamina > 0 ? [`${formatCharge(stamina)} ${STAMINA}`] : []),
    ...(food.wheat > 0 ? [`${formatCharge(food.wheat)} wheat`] : []),
    ...(food.fish > 0 ? [`${formatCharge(food.fish)} fish`] : []),
  ];
  return { line, cost: pieces.length > 0 ? joinPieces(pieces) : null };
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
  if (holds === "target") return ATTACK;
  return explored ? MOVE : EXPLORE;
};

/**
 * Why no order leads here, as the planner recorded it; a fogged tile it said nothing of is only unexplored, and a
 * revealed one it said nothing of has nothing to say.
 */
const refusalLine = ({ refusal, staminaWait, staminaHeld, explored, site }: TileOrder): string | null => {
  if (refusal?.reason === "too-far" && site) return SITE_USE_WORDS.moveBeside;
  if (refusal) return reasonLine(orderRefusalReason(refusal, { held: staminaHeld, wait: staminaWait }));
  return explored ? null : UNEXPLORED;
};

export const orderRefusalReason = (
  refusal: OrderRefusal,
  short?: { held: number | undefined; wait: number | undefined },
): Reason =>
  refusal.reason === "stamina"
    ? {
        kind: "short",
        of: "stamina",
        held: short?.held,
        need: refusal.need,
        wait: short?.wait,
      }
    : { kind: "failed", line: ORDER_REFUSAL_WORDS[refusal.reason] };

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
