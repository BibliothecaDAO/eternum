import { compareAspectMembers, gloryAmount, type RaceMemberRow } from "@bibliothecadao/eternum/game-client";
import type { HeraldAspectRosterMember } from "@bibliothecadao/eternum/game-sync";
import { formatAmount, type AspectId } from "@bibliothecadao/types";

import type { Rank } from "@/three/ui/parts/ranked-face";

import { gloryRankOf } from "../glory-rank";
import { gloryOf } from "./race-home";

type RosterMember = Omit<HeraldAspectRosterMember, "owner" | "realm_id"> & {
  owner: string | null;
  realm_id: number | null;
  place?: number;
};

interface GloryRoster {
  total: number;
  members: RosterMember[];
}

export interface GloryRow {
  key: string;
  rank: number | null;
  aspect?: AspectId;
  owner: string;
  gloryRank: Rank | undefined;
  own: boolean;
  glory: string;
}

export interface GloryIdentity {
  owner: string;
  realm_id: number;
  ancient_seal: boolean;
  eternal_glory?: string;
}

export const globalPlaces = (aspects: readonly { members: readonly RaceMemberRow[] }[]): ReadonlyMap<bigint, number> =>
  new Map(
    aspects
      .flatMap(({ members }) => members)
      .toSorted(compareAspectMembers)
      .map((member, index) => [member.home, index + 1]),
  );

export const nativeAspectRoster = (
  members: readonly RaceMemberRow[],
  identityOf: (home: bigint) => GloryIdentity | null,
  places: ReadonlyMap<bigint, number>,
): GloryRoster => ({
  total: members.length,
  members: members.map((member, index) => ({
    rank: index + 1,
    place: places.get(member.home),
    entity_id: member.home.toString(),
    glory: member.glory.toString(),
    ...(identityOf(member.home) ?? { owner: null, realm_id: null, ancient_seal: false }),
  })),
});

const isNamed = (member: RosterMember): member is HeraldAspectRosterMember =>
  member.owner !== null && member.realm_id !== null;

export const unnamedMembers = (rosters: readonly { roster: GloryRoster }[]): number =>
  rosters.reduce((sum, { roster }) => sum + roster.members.filter((member) => !isNamed(member)).length, 0);

export const mergeAspectRosters = <M extends RosterMember>(
  rosters: readonly { aspect: AspectId; roster: { total: number; members: readonly M[] } }[],
): { total: number; rows: { aspect: AspectId; rank: number; member: M }[] } => ({
  total: rosters.reduce((sum, { roster }) => sum + roster.total, 0),
  rows: rosters
    .flatMap(({ aspect, roster }) => roster.members.map((member) => ({ aspect, member })))
    .toSorted((left, right) =>
      compareAspectMembers(
        { glory: BigInt(left.member.glory), home: BigInt(left.member.entity_id) },
        { glory: BigInt(right.member.glory), home: BigInt(right.member.entity_id) },
      ),
    )
    .map((entry, index) => ({ ...entry, rank: entry.member.place ?? index + 1 })),
});

interface RosterPlace {
  rank: number;
  member: { glory: string };
}

export const placeFor = (amount: number, place: number): number | null => (amount > 0 ? place : null);

export const racePlaceOf = (row: RosterPlace | undefined): number | null =>
  row ? placeFor(gloryOf(row.member), row.rank) : null;

export const gloryRowOf = (
  rank: number,
  member: HeraldAspectRosterMember,
  own: boolean,
  aspect?: AspectId,
): GloryRow => {
  return {
    key: member.entity_id,
    rank: racePlaceOf({ rank, member }),
    aspect,
    owner: member.owner,
    gloryRank: gloryRankOf(member.eternal_glory),
    own,
    glory: formatAmount(gloryAmount(member.glory)),
  };
};

export const boardRows = (
  rosters: readonly { aspect: AspectId; roster: GloryRoster }[],
  ownHome: string | null,
): GloryRow[] =>
  mergeAspectRosters(rosters).rows.flatMap(({ aspect, rank, member }) =>
    isNamed(member) ? [gloryRowOf(rank, member, member.entity_id === ownHome, aspect)] : [],
  );
