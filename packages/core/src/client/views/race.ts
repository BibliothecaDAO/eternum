import { aspects, RESOURCE_PRECISION, type AspectId } from "@bibliothecadao/types";
import { type NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";
import type { BoonKind } from "./boons";

export const RACE_MODELS = [
  "RaceGoal",
  "RaceMember",
  "AspectHyperstructure",
  "RaceResult",
  "HomeAspect",
  "AspectMembers",
  "Structure",
  "EntityName",
  "GameRegistry",
  "AltarMinutes",
  "DeepRules",
] as const;

export interface RaceMemberRow {
  home: bigint;
  glory: bigint;
  contribution: bigint;
  mine: boolean;
}

export interface AltarBar {
  minutes: Record<BoonKind, number>;
  full: number;
}

export interface RaceBoard {
  rules: NativeRows["RaceGoal"];
  result: NativeRows["RaceResult"] | null;
  standings: (NativeRows["AspectHyperstructure"] & { rank: number; finished: boolean })[];
  aspects: { aspect: number; members: RaceMemberRow[] }[];
  altars: Record<AspectId, AltarBar> | null;
  own: {
    aspect: number;
    members: RaceMemberRow[];
  } | null;
}

/** Null means the preset has no race; incomplete native facts never become zero Glory or an empty leaderboard. */
export function readRaceBoard(
  store: NativeFactStore,
  gameId: number,
  home: bigint | null,
): NativeFactResult<{ race: RaceBoard | null }> {
  const complete = store.absenceKnown("RaceGoal", { game_id: gameId });
  if (!complete.known) return complete;
  const rules = store.get("RaceGoal", { game_id: gameId });
  if (!rules) return { known: { race: null } };
  const rows: NativeRows["AspectHyperstructure"][] = [];
  for (const aspect of aspects) {
    const row = store.get("AspectHyperstructure", { game_id: gameId, aspect: aspect.id });
    if (!row) return { unknown: "MISSING_ASPECT_HYPERSTRUCTURE" };
    rows.push(row);
  }
  const standings = rankRaceStandings(rows, rules.height);
  const rosters: RaceBoard["aspects"] = [];
  for (const { id } of aspects) {
    const members = readAspectMembers(store, gameId, id, home);
    if (!members.known) return members;
    rosters.push({ aspect: id, members: members.known.members });
  }
  const own = readOwnAspect(store, gameId, home, rosters);
  if (!own.known) return own;
  const altars = readAltarBars(store, gameId);
  if (!altars.known) return altars;
  return {
    known: {
      race: {
        rules,
        standings,
        result: store.get("RaceResult", { game_id: gameId }) ?? null,
        aspects: rosters,
        altars: altars.known.altars,
        own: own.known.own,
      },
    },
  };
}

function readAltarBars(store: NativeFactStore, gameId: number): NativeFactResult<{ altars: RaceBoard["altars"] }> {
  if (!store.get("DeepRules", { game_id: gameId })) return { known: { altars: null } };
  const bars: [AspectId, AltarBar][] = [];
  for (const { id } of aspects) {
    const bar = readAltarBar(store, gameId, id);
    if (!bar.known) return bar;
    bars.push([id, bar.known]);
  }
  return { known: { altars: Object.fromEntries(bars) as Record<AspectId, AltarBar> } };
}

export function readAltarBar(store: NativeFactStore, gameId: number, aspect: number): NativeFactResult<AltarBar> {
  const held = store.requireOrAbsent("AltarMinutes", { game_id: gameId, aspect });
  if (!held.known) return held;
  const { traveller, hunter, worker, warrior } = held.known;
  return {
    known: {
      minutes: { Traveller: traveller, Hunter: hunter, Worker: worker, Warrior: warrior },
      full: store.require("DeepRules", { game_id: gameId }).altar_threshold,
    },
  };
}

function readAspectMembers(
  store: NativeFactStore,
  gameId: number,
  aspect: number,
  home: bigint | null,
): NativeFactResult<{ members: RaceMemberRow[] }> {
  const count = store.get("AspectMembers", { game_id: gameId, aspect });
  if (!count) {
    const absent = store.absenceKnown("AspectMembers", { game_id: gameId, aspect });
    if (!absent.known) return absent;
  }
  const memberships = [...store.inGame("HomeAspect", gameId)].filter((row) => row.aspect === aspect);
  if (memberships.length !== (count?.members ?? 0)) return { unknown: "INCOMPLETE_ASPECT_MEMBERS" };
  const members: RaceMemberRow[] = [];
  for (const row of memberships) {
    const member = store.requireOrAbsent("RaceMember", { game_id: gameId, entity_id: row.home });
    if (!member.known) return member;
    members.push({
      home: row.home,
      glory: member.known.glory,
      contribution: member.known.contribution,
      mine: row.home === home,
    });
  }
  members.sort(compareAspectMembers);
  return { known: { members } };
}

function readOwnAspect(
  store: NativeFactStore,
  gameId: number,
  home: bigint | null,
  rosters: RaceBoard["aspects"],
): NativeFactResult<{ own: RaceBoard["own"] }> {
  if (home === null) return { known: { own: null } };
  const membership = store.get("HomeAspect", { game_id: gameId, home });
  if (!membership) return { unknown: "MISSING_HOME_ASPECT" };
  const { aspect } = membership;
  if (!store.get("AspectMembers", { game_id: gameId, aspect })) return { unknown: "INCOMPLETE_ASPECT_MEMBERS" };
  const members = rosters.find((roster) => roster.aspect === aspect)?.members ?? [];
  return { known: { own: { aspect, members } } };
}

export const gloryAmount = (raw: bigint | string): number => Number(BigInt(raw)) / RESOURCE_PRECISION;

export const compareAspectMembers = (a: { glory: bigint; home: bigint }, b: { glory: bigint; home: bigint }): number =>
  a.glory === b.glory ? (a.home < b.home ? -1 : 1) : a.glory > b.glory ? -1 : 1;

export function rankRaceStandings<Row extends { aspect: number; height: number }>(
  rows: readonly Row[],
  finishHeight: number,
): (Row & { rank: number; finished: boolean })[] {
  const ranked = rows.map((row) => {
    if (row.height > finishHeight) throw new Error("Race height exceeds its finish");
    return { ...row, rank: 0, finished: finishHeight > 0 && row.height === finishHeight };
  });
  ranked.sort((a, b) => b.height - a.height || a.aspect - b.aspect);
  ranked.forEach((row, index) => {
    row.rank = index + 1;
  });
  return ranked;
}
