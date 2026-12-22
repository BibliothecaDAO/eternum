import type { Side } from "@/tokens";

import type { IconMeaning } from "./icon-meaning";

export type MarkerOwner = Side | "nobody" | `seat-${number}`;

export const markerSide = (owner: MarkerOwner): Side | { seat: number | null } => {
  if (owner === "nobody") return { seat: null };
  return isSeat(owner) ? { seat: Number(owner.slice(5)) } : owner;
};

export const markerShape = (owner: MarkerOwner): "circle" | "square" | "triangle" | "diamond" => {
  if (isSeat(owner)) return "circle";
  return ({ own: "circle", ally: "square", enemy: "triangle", neutral: "diamond", nobody: "diamond" } as const)[owner];
};

const isSeat = (owner: MarkerOwner): owner is `seat-${number}` => owner.startsWith("seat-");

const REALM_EMBLEMS: Partial<Record<IconMeaning, { size: number; y: number }>> = {
  "map-realm-0": { size: 25, y: -12.5 },
  "map-realm-1": { size: 24.5, y: -12.75 },
  "map-realm-2": { size: 22, y: -11 },
  "map-realm-3": { size: 25.5, y: -13.75 },
};

export const markerEmblem = (name: IconMeaning): { size: number; y: number } =>
  REALM_EMBLEMS[name] ?? { size: 18, y: -10 };
