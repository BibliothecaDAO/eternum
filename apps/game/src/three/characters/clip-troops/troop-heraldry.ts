import { ASPECT_HEX } from "@/tokens";
import { aspects, catalogOrder, orders, type AspectId } from "@bibliothecadao/types";
import { loadAspectEmblem, loadOrderEmblem } from "../../structures/settlement-appearance";

export type TroopShieldEmblem =
  | { readonly kind: "order"; readonly orderId: number }
  | { readonly kind: "aspect"; readonly aspect: AspectId };

export interface TroopHeraldryInput {
  realmOrder?: number;
  realmAspect?: AspectId | null;
  fallbackColor: string;
  shieldEmblemOverride?: TroopShieldEmblem | null;
  clothColorOverride?: string;
}

export interface TroopHeraldry {
  shieldEmblem: TroopShieldEmblem | undefined;
  clothColor: string;
}

const VALID_ORDER_IDS: ReadonlySet<number> = new Set(
  orders.filter((order) => order.orderId > 0).map((order) => order.orderId),
);
const VALID_ASPECT_IDS: ReadonlySet<AspectId> = new Set(aspects.map((aspect) => aspect.id));

function resolveKnownOrder(orderId: number | undefined) {
  if (orderId === undefined || !VALID_ORDER_IDS.has(orderId)) return undefined;
  return catalogOrder(orderId);
}

function resolveKnownAspect(aspect: AspectId | null | undefined): AspectId | undefined {
  if (aspect === undefined || aspect === null || !VALID_ASPECT_IDS.has(aspect)) return undefined;
  return aspect;
}

function colorForOrder(orderId: number): string | undefined {
  const order = resolveKnownOrder(orderId);
  if (!order) return undefined;
  return order.aspect !== null ? ASPECT_HEX[order.aspect] : order.color;
}

function validateEmblem(emblem: TroopShieldEmblem): TroopShieldEmblem | undefined {
  if (emblem.kind === "order") {
    const order = resolveKnownOrder(emblem.orderId);
    return order ? { kind: "order", orderId: order.orderId } : undefined;
  }
  const aspect = resolveKnownAspect(emblem.aspect);
  return aspect !== undefined ? { kind: "aspect", aspect } : undefined;
}

function resolveOverrideHeraldry(
  override: TroopShieldEmblem | null,
  fallbackColor: string,
  clothColorOverride?: string,
): TroopHeraldry {
  if (override === null) {
    return { shieldEmblem: undefined, clothColor: clothColorOverride ?? fallbackColor };
  }
  const shieldEmblem = validateEmblem(override);
  const emblemColor =
    shieldEmblem?.kind === "order"
      ? colorForOrder(shieldEmblem.orderId)
      : shieldEmblem?.kind === "aspect"
        ? ASPECT_HEX[shieldEmblem.aspect]
        : undefined;
  return {
    shieldEmblem,
    clothColor: clothColorOverride ?? emblemColor ?? fallbackColor,
  };
}

export function resolveTroopHeraldry(input: TroopHeraldryInput): TroopHeraldry {
  if (input.shieldEmblemOverride !== undefined) {
    return resolveOverrideHeraldry(input.shieldEmblemOverride, input.fallbackColor, input.clothColorOverride);
  }
  const order = resolveKnownOrder(input.realmOrder);
  const aspect = resolveKnownAspect(input.realmAspect);
  const shieldEmblem: TroopShieldEmblem | undefined = order
    ? { kind: "order", orderId: order.orderId }
    : aspect !== undefined
      ? { kind: "aspect", aspect }
      : undefined;
  const aspectColor = aspect !== undefined ? ASPECT_HEX[aspect] : undefined;
  const orderColor = order ? (order.aspect !== null ? ASPECT_HEX[order.aspect] : order.color) : undefined;
  return {
    shieldEmblem,
    clothColor: input.clothColorOverride ?? aspectColor ?? orderColor ?? input.fallbackColor,
  };
}

export function troopShieldEmblemKey(emblem: TroopShieldEmblem | undefined): string {
  if (!emblem) return "";
  return emblem.kind === "order" ? `order:${emblem.orderId}` : `aspect:${emblem.aspect}`;
}

export function loadTroopShieldEmblem(emblem: TroopShieldEmblem): Promise<CanvasImageSource | undefined> {
  return emblem.kind === "order" ? loadOrderEmblem(emblem.orderId) : loadAspectEmblem(emblem.aspect);
}
