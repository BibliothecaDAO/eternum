import { aspects, layerName, type AspectId } from "@bibliothecadao/types";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { mapDay } from "./days";
import { DEEP_DEPTH, type ExpeditionSpireView, hasSharedDeep, readExpeditionRules } from "./expeditions";
import { readDefaultTick } from "./timestamp";
import { journeyDistance, surfaceNeighborAtDistance } from "./travel";

export type DeepGeometryRules = Pick<NativeRows["DeepRules"], "ring_spacing" | "growth" | "edge_rings">;
type DeepTile = { col: number; row: number };
type LayerTile = DeepTile & { alt: boolean };

export function deepCenter(spacing: number): DeepTile {
  return { col: Math.floor(spacing / 2), row: spacing * 3 + Math.floor(spacing / 2) };
}

export function deepGateRadius(rules: DeepGeometryRules, size: number): number {
  return rules.ring_spacing * (size + 2);
}

export function deepMapRadius(rules: DeepGeometryRules, size: number): number {
  return deepGateRadius(rules, size) + rules.ring_spacing * rules.edge_rings;
}

export function deepAxialToTile(spacing: number, [q, r]: readonly [number, number]): DeepTile {
  const center = deepCenter(spacing);
  const row = center.row + r;
  return { col: center.col + q + Math.ceil(row / 2) - Math.ceil(center.row / 2), row };
}

function distanceFromHeart(spacing: number, tile: DeepTile): number {
  const center = deepCenter(spacing);
  return journeyDistance({ x: center.col, y: center.row }, { x: tile.col, y: tile.row });
}

export function deepRingAt(spacing: number, rules: DeepGeometryRules, size: number, tile: DeepTile): number {
  const distance = distanceFromHeart(spacing, tile);
  if (distance > deepGateRadius(rules, size)) return size + 3;
  return Math.floor((distance + Math.floor(rules.ring_spacing / 2)) / rules.ring_spacing);
}

export function isOnDeepMap(spacing: number, rules: DeepGeometryRules, size: number, tile: LayerTile): boolean {
  const largestRadius = deepMapRadius(rules, 1 + rules.growth.length);
  return (
    !tile.alt && spacing >= 2 * largestRadius + 2 && distanceFromHeart(spacing, tile) <= deepMapRadius(rules, size)
  );
}

export function isDeepTile(spacing: number, rules: DeepGeometryRules, tile: LayerTile): boolean {
  return isOnDeepMap(spacing, rules, 1 + rules.growth.length, tile);
}

export const deepSiteCount = (size: number): number => 7 + 3 * size * (size + 1);

export function latestDeepDay(
  store: Pick<NativeFactStore, "inGame">,
  gameId: number,
): NativeRows["DeepDay"] | undefined {
  let latest: NativeRows["DeepDay"] | undefined;
  for (const day of store.inGame("DeepDay", gameId)) {
    if (!latest || day.day > latest.day) latest = day;
  }
  return latest;
}

export function deepMapSize(store: Pick<NativeFactStore, "inGame">, gameId: number): number | undefined {
  return latestDeepDay(store, gameId)?.size;
}

const gateEdges = [3, 5, 0, 2] as const;

export function deepGate(spacing: number, rules: DeepGeometryRules, size: number, point: number): DeepTile {
  const edge = gateEdges[point];
  if (edge === undefined) throw new Error(`Invalid ${layerName(3)} gate point ${point}`);
  const radius = deepGateRadius(rules, size);
  const half = Math.floor(radius / 2);
  return onRing(spacing, radius, edge, point % 2 === 0 ? half : radius - half);
}

function onRing(spacing: number, radius: number, corner: number, step: number): DeepTile {
  const center = deepCenter(spacing);
  const from = surfaceNeighborAtDistance({ x: center.col, y: center.row }, corner, radius);
  const { x, y } = surfaceNeighborAtDistance(from, (corner + 2) % 6, step);
  return { col: x, row: y };
}

export function deepLayout(
  spacing: number,
  rules: DeepGeometryRules,
  size: number,
): Array<DeepTile & { ring: number }> {
  const sites = [{ ...deepCenter(spacing), ring: 0 }];
  const append = (ring: number, corner: number, step: number) =>
    sites.push({ ...onRing(spacing, ring * rules.ring_spacing, corner, step * rules.ring_spacing), ring });
  for (let corner = 0; corner < 6; corner++) append(1, corner, 0);
  for (let tier = 1; tier <= size; tier++) {
    for (let corner = 0; corner < 6; corner++) {
      for (let step = 1; step < tier; step++) append(tier, corner, step);
    }
    for (let corner = 0; corner < 6; corner++) append(tier + 1, corner, 0);
  }
  return sites;
}

export function deepDayAt(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  now: number,
): NativeRows["DeepDay"] | undefined {
  const calendar = readExpeditionRules(store, gameId);
  const day = calendar && mapDay(calendar, now);
  return day ? store.get("DeepDay", { game_id: gameId, day: BigInt(day.index) }) : undefined;
}

export const isSpireOpen = (
  store: Pick<NativeFactStore, "get">,
  { targetDepth, realm }: Pick<ExpeditionSpireView, "targetDepth" | "realm">,
  now: number,
): boolean =>
  targetDepth !== DEEP_DEPTH ||
  !hasSharedDeep(store, realm.game_id) ||
  isDeepShadowBeaten(store, realm.game_id, realm.entity_id, now);

function isDeepShadowBeaten(store: Pick<NativeFactStore, "get">, gameId: number, home: bigint, now: number): boolean {
  const calendar = readExpeditionRules(store, gameId);
  const day = calendar && mapDay(calendar, now);
  const aspect = store.get("HomeAspect", { game_id: gameId, home })?.aspect;
  if (!day || !aspect) return false;
  return store.get("DeepShadow", { game_id: gameId, aspect, day: BigInt(day.index) })?.beaten === true;
}

export function deepViewFor(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  home: bigint | null,
  spacing: number,
  now = readDefaultTick(),
): DeepTile {
  const rules = store.get("DeepRules", { game_id: gameId });
  if (!rules) throw new Error("A gate view needs the game's DeepRules row");
  const day = now === undefined ? undefined : deepDayAt(store, gameId, now);
  const aspect = home === null ? undefined : store.get("HomeAspect", { game_id: gameId, home })?.aspect;
  return day && aspect ? deepGate(spacing, rules, day.size, day.points[aspect - 1]!) : deepCenter(spacing);
}

export function deepGateTiles(
  rules: DeepGeometryRules,
  day: Pick<NativeRows["DeepDay"], "size" | "points">,
  spacing: number,
): (DeepTile & { aspect: AspectId; point: number })[] {
  if (day.points.length !== aspects.length || new Set(day.points).size !== aspects.length)
    throw new Error("Invalid Deep gate assignment");
  return aspects.map(({ id }) => {
    const point = day.points[id - 1]!;
    return { aspect: id, point, ...deepGate(spacing, rules, day.size, point) };
  });
}

export type DeepZone = "ring" | "field" | "rim";

export function deepZoneBounds(rules: DeepGeometryRules, size: number): { ringRadii: number[]; rimBeyond: number } {
  return {
    ringRadii: Array.from({ length: size + 1 }, (_, i) => (i + 1) * rules.ring_spacing),
    rimBeyond: (size + 1) * rules.ring_spacing + 1,
  };
}

export function deepZoneAt(spacing: number, rules: DeepGeometryRules, size: number, hex: DeepTile): DeepZone | null {
  if (!isDeepTile(spacing, rules, { ...hex, alt: false })) return null;
  const distance = distanceFromHeart(spacing, hex);
  const bounds = deepZoneBounds(rules, size);
  if (bounds.ringRadii.includes(distance)) return "ring";
  return distance > bounds.rimBeyond ? "rim" : "field";
}
