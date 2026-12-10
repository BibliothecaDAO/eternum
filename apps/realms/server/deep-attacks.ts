import { mapCenter } from "@bibliothecadao/eternum";
import { STAMINA_MODELS } from "@bibliothecadao/eternum/troop-stamina";
import { readDeepSite, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { readHistoryStory, type DeepAttackKind } from "@bibliothecadao/notifications";
import { aspectName, type AspectId } from "@bibliothecadao/types";

export const DEEP_ATTACK_MODELS = [
  ...STAMINA_MODELS,
  "DeepSite",
  "DeepDay",
  "DeepTick",
  "GarrisonSlot",
  "Guard",
  "HomeAspect",
] as const;

export interface DeepAttack {
  kind: DeepAttackKind;
  account: string;
  gameId: number;
  siteId: string;
  siteName: string;
  col: number;
  row: number;
  takerAspect: string | null;
  at: number;
}

type DeepEvent =
  | { type: "fight"; gameId: number; siteId: bigint; defenderHome: bigint; defender: string; fell: boolean; at: number }
  | { type: "capture"; gameId: number; siteId: bigint; previousOwner: string; newOwner: string; at: number };

export function readDeepEvent(model: string, value: Record<string, unknown>): DeepEvent | null {
  const read = readHistoryStory(model, value);
  if (!read) return null;
  const gameId = Number(value.game_id);
  const at = Number(value.timestamp) * 1000;
  if (read.story === "BattleEvent") {
    const defender = side(read.payload.defender);
    const defenderHome = BigInt(String(read.payload.defender_owner ?? 0));
    if (!defender || defenderHome === 0n) return null;
    return {
      type: "fight",
      gameId,
      siteId: BigInt(String(read.payload.defender_id)),
      defenderHome,
      defender: defender.player,
      fell: defender.after === 0n,
      at,
    };
  }
  if (read.story !== "StructureCapturedStory") return null;
  const previousOwner = account(read.payload.previous_owner);
  const newOwner = account(read.payload.new_owner);
  if (!previousOwner || !newOwner) return null;
  return { type: "capture", gameId, siteId: BigInt(String(value.entity_id)), previousOwner, newOwner, at };
}

export function planDeepAttacks(store: NativeFactStore, events: readonly DeepEvent[]): DeepAttack[] {
  if (events.length === 0) return [];
  const aspects = readAspectMembers(store, events[0]!.gameId);
  return events.flatMap((event) => {
    const site = readDeepSite(store, Math.floor(event.at / 1000), event.siteId, event.gameId);
    if (!site) return [];
    const center = mapCenter(store.require("SliceRules", { game_id: event.gameId }).map_center_offset);
    const place = {
      gameId: event.gameId,
      siteId: String(event.siteId),
      siteName: site.name,
      col: site.position.x - center,
      row: site.position.y - center,
      at: event.at,
    };
    if (event.type === "fight") return fightAlerts(store, aspects, event, place);
    return captureAlerts(aspects, event, place);
  });
}

type Place = Omit<DeepAttack, "kind" | "account" | "takerAspect">;

function fightAlerts(
  store: NativeFactStore,
  aspects: AspectMembers,
  event: Extract<DeepEvent, { type: "fight" }>,
  place: Place,
): DeepAttack[] {
  const aspect = store.get("HomeAspect", { game_id: event.gameId, home: event.defenderHome })?.aspect;
  const guard: DeepAttack = {
    ...place,
    kind: event.fell ? "guard-fell" : "guard-attacked",
    account: event.defender,
    takerAspect: null,
  };
  const teammates = (aspect === undefined ? [] : (aspects.members.get(aspect) ?? []))
    .filter((member) => member !== event.defender)
    .map((member): DeepAttack => ({ ...place, kind: "aspect-site-attacked", account: member, takerAspect: null }));
  return [guard, ...teammates];
}

function captureAlerts(
  aspects: AspectMembers,
  event: Extract<DeepEvent, { type: "capture" }>,
  place: Place,
): DeepAttack[] {
  const lost = aspects.of.get(event.previousOwner);
  const taker = aspects.of.get(event.newOwner);
  if (lost === undefined || taker === undefined || lost === taker) return [];
  const takerAspect = aspectName(taker as AspectId);
  return (aspects.members.get(lost) ?? []).map((member) => ({
    ...place,
    kind: "site-lost",
    account: member,
    takerAspect,
  }));
}

interface AspectMembers {
  of: Map<string, number>;
  members: Map<number, string[]>;
}

function readAspectMembers(store: NativeFactStore, gameId: number): AspectMembers {
  const of = new Map<string, number>();
  for (const home of store.inGame("HomeAspect", gameId)) {
    if (home.aspect === 0) continue;
    const owner = store.get("Structure", { game_id: gameId, entity_id: home.home })?.owner;
    const member = owner === undefined ? null : account(owner);
    if (member && !of.has(member)) of.set(member, home.aspect);
  }
  const members = new Map<number, string[]>();
  for (const [member, aspect] of of) members.set(aspect, [...(members.get(aspect) ?? []), member]);
  return { of, members };
}

function side(value: unknown): { player: string; after: bigint } | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const player = account(record.player);
  return player ? { player, after: BigInt(String(record.after ?? 0)) } : null;
}

function account(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const address = BigInt(String(value));
  return address === 0n ? null : `0x${address.toString(16)}`;
}
