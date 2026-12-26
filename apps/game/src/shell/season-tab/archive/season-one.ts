import { canonicalRealm } from "@bibliothecadao/eternum";
import type { HeraldAspectRosterMember, HeraldPlayerStructure } from "@bibliothecadao/eternum/game-sync";
import { gloryAmount } from "@bibliothecadao/eternum/game-client";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import { StructureType, type AspectId } from "@bibliothecadao/types";

import seasonOne from "../../../../../../packages/core/src/sync/season-archives/season-one.json";
import {
  seasonOneRealmOf,
  type SeasonOneArchive,
  type SeasonOneRealm,
} from "../../../../../../packages/core/src/sync/season-archives/season-one";
import type { RaceDeeds } from "../race-home";

const ARCHIVE = seasonOne as unknown as SeasonOneArchive;
const REALMS = ARCHIVE.realms.map(seasonOneRealmOf);
const ROW_BITS = 16n;
const PLAYERS = BigInt(ARCHIVE.chain_id) << ROW_BITS;

export const seasonOnePlayerOf = (row: number): string => `0x${(PLAYERS | BigInt(row)).toString(16)}`;

export const seasonOneRowOf = (player: string | bigint): number | null => {
  const offset = BigInt(player) - PLAYERS;
  return offset > 0n && offset <= BigInt(REALMS.length) ? Number(offset) : null;
};

const realmOfRow = (row: number): SeasonOneRealm => {
  const realm = REALMS[row - 1];
  if (!realm) throw new Error(`Season 1 has no row ${row}`);
  return realm;
};

export const seasonOneRealmName = (row: number): string => canonicalRealm(realmOfRow(row).realmId).name;

export const SEASON_ONE = {
  ...ARCHIVE.game,
  clock_scale: ARCHIVE.game.clock_scale ?? 1,
  chainId: ARCHIVE.chain_id,
};

export const isSeasonOne = ({ chainId, gameId }: GameRef): boolean =>
  chainId.toLowerCase() === ARCHIVE.chain_id && gameId === ARCHIVE.game.game_id;

export const seasonOneOf = (row: number | null) => {
  if (row === null) return SEASON_ONE;
  const { realmId, aspect, level, seal } = realmOfRow(row);
  const home: HeraldPlayerStructure = {
    entity_id: row,
    name: seasonOneRealmName(row),
    category: StructureType.Realm,
    level,
    realm_id: realmId,
    coord_x: null,
    coord_y: null,
    resources_packed: "0",
    aspect,
    has_wonder: false,
    realm_skin: 0,
  };
  return {
    ...SEASON_ONE,
    player_state: {
      registered: true,
      settled: true,
      held_realm_id: realmId,
      has_home_source: false,
      taken_realm_ids: [],
      structures: [home],
      fragments: null,
      ancient_seal: seal,
    },
  };
};

export const seasonOneRoster = (aspect: AspectId): HeraldAspectRosterMember[] =>
  REALMS.flatMap((realm, index) => (realm.aspect === aspect ? [{ realm, row: index + 1 }] : [])).map(
    ({ realm, row }, index) => ({
      rank: index + 1,
      entity_id: String(row),
      realm_id: realm.realmId,
      owner: seasonOnePlayerOf(row),
      glory: realm.glory.toString(),
      ancient_seal: realm.seal,
    }),
  );

export const seasonOneStanding = (row: number): { glory: number; rank: number | null } => {
  const { aspect, glory } = realmOfRow(row);
  const member = seasonOneRoster(aspect).find(({ entity_id }) => entity_id === String(row));
  return { glory: gloryAmount(glory.toString()), rank: glory > 0n ? (member?.rank ?? null) : null };
};

export const seasonOneDeeds = (row: number): RaceDeeds => {
  const { contribution, level, deepest, quests, battles, tiles, sites } = realmOfRow(row);
  return {
    home: row,
    height: Math.floor(gloryAmount(contribution.toString())),
    level,
    deepest,
    quests,
    sites: { ...sites, total: Object.values(sites).reduce((sum, count) => sum + count, 0) },
    battles: { count: battles, more: false },
    tiles: { count: tiles, more: false },
  };
};

export const seasonOneLords = (row: number): number => Math.floor(realmOfRow(row).lords);

export const seasonOnePaid = (aspect: AspectId | null = null) => {
  const paid = REALMS.filter((realm) => realm.lords > 0 && (aspect === null || realm.aspect === aspect));
  return { lords: Math.round(paid.reduce((sum, { lords }) => sum + lords, 0)), players: paid.length };
};
