import { type AspectId, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import type { RaceMemberRow } from "@bibliothecadao/eternum/game-client";
import { expect, it } from "vitest";

import {
  boardRows,
  globalPlaces,
  type GloryIdentity,
  gloryRowOf,
  mergeAspectRosters,
  nativeAspectRoster,
} from "./glory-rows";

const ASPECTS = [1, 2, 3, 4] as const;
const OWN = 7n;

const member = (home: number, glory: number): RaceMemberRow => ({
  home: BigInt(home),
  glory: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
  contribution: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
  mine: BigInt(home) === OWN,
});

const identityOf = (home: bigint): GloryIdentity => ({
  owner: `0x${(0x100n + home).toString(16)}`,
  realm_id: Number(home),
  ancient_seal: false,
});

const nativeRosters = (
  native: Record<AspectId, RaceMemberRow[]>,
  named: (home: bigint) => GloryIdentity | null = identityOf,
) => {
  const places = placesOf(native);
  return ASPECTS.map((aspect) => ({ aspect, roster: nativeAspectRoster(native[aspect], named, places) }));
};

const placesOf = (native: Record<AspectId, RaceMemberRow[]>) =>
  globalPlaces(ASPECTS.map((aspect) => ({ members: native[aspect] })));

const OWN_HOME = String(OWN);

const SMALL: Record<AspectId, RaceMemberRow[]> = {
  1: [member(9, 3750), member(7, 1250)],
  2: [member(11, 2100), member(12, 640)],
  3: [member(13, 1800)],
  4: [],
};

it("gives the game, ranked from native rows, the same board rows the app builds from Herald's roster", () => {
  const served = ASPECTS.map((aspect) => ({
    aspect,
    roster: {
      total: SMALL[aspect].length,
      members: SMALL[aspect].map((row, index) => ({
        rank: index + 1,
        entity_id: row.home.toString(),
        ...identityOf(row.home),
        glory: row.glory.toString(),
      })),
    },
  }));
  const app = mergeAspectRosters(served).rows.map(({ rank, member: row, aspect }) =>
    gloryRowOf(rank, row, row.entity_id === String(OWN), aspect),
  );
  const game = boardRows(nativeRosters(SMALL), OWN_HOME);
  expect(game).toEqual(app);
  expect(game.map(({ key, rank, own }) => [key, rank, own])).toEqual([
    ["9", 1, false],
    ["11", 2, false],
    ["13", 3, false],
    ["7", 4, true],
    ["12", 5, false],
  ]);
});

it("keeps every member a source names, past the first ten, with the player's own row at its place", () => {
  const crowd = Array.from({ length: 12 }, (_, index) => member(100 + index, 5000 - index * 100));
  const native: Record<AspectId, RaceMemberRow[]> = { 1: [...crowd, member(7, 40)], 2: [member(21, 60)], 3: [], 4: [] };
  const rows = boardRows(
    nativeRosters(native, (home) => (home === 21n ? null : identityOf(home))),
    OWN_HOME,
  );
  expect(rows.map(({ key }) => key)).toEqual([...crowd.map(({ home }) => String(home)), "7"]);
  expect(rows.at(-1)).toMatchObject({ rank: 14, own: true, aspect: 1 });
});

it("keeps every drawn row's native place while a rival's name is still unknown", () => {
  const rivalsUnnamed = (home: bigint) => (home === 11n || home === 13n ? null : identityOf(home));
  const rows = boardRows(nativeRosters(SMALL, rivalsUnnamed), OWN_HOME);
  expect(rows.map(({ key, rank, own }) => [key, rank, own])).toEqual([
    ["9", 1, false],
    ["7", 4, true],
    ["12", 5, false],
  ]);
});

it("ranks the player's drawn row at the same global place as their own place when another Aspect has more rivals ahead", () => {
  const crowd = Array.from({ length: 12 }, (_, index) => member(200 + index, 5000 - index * 100));
  const native: Record<AspectId, RaceMemberRow[]> = { 1: [member(7, 40)], 2: crowd, 3: [], 4: [] };
  const drawn = boardRows(nativeRosters(native), OWN_HOME).find((row) => row.own);
  expect(drawn?.rank).toBe(13);
});
