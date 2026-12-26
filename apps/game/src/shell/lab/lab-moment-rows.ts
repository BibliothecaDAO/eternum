import type { NativeModelName, NativeRows } from "@bibliothecadao/eternum/game-client";
import { type AspectId, type RealmLevels, StructureType } from "@bibliothecadao/types";

import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { gameRegistryRow } from "../../../../../packages/core/src/test-support/game-registry";

export const LAB_MAP_CENTER_OFFSET = release.definition.rules.map_center_offset;

export interface MomentRows {
  gameId: number;
  player: string;
  home: number;
  aspect: AspectId;
  castle: RealmLevels;
  startsAt: number;
  endsAt: number;
  dayUnit: number;
  bossBeaten?: boolean;
  boonDays?: readonly number[];
  claimed?: readonly NativeRows["PackClaimed"]["pack_id"][];
  boonsClaimed?: readonly number[];
  giftReceived?: boolean;
  race?: { glory: string; contribution: string };
  achievements?: readonly { achievement: number; count: string }[];
}

const momentRows = ({
  gameId,
  player,
  home,
  aspect,
  castle,
  startsAt,
  endsAt,
  dayUnit,
  bossBeaten = false,
  boonDays = [],
  claimed = [],
  boonsClaimed = [],
  giftReceived = false,
  race = { glory: "2430000000000", contribution: "1240" },
  achievements = [],
}: MomentRows): Partial<Record<NativeModelName, readonly object[]>> => ({
  Structure: [
    {
      game_id: gameId,
      entity_id: home,
      owner: player,
      base: {
        category: StructureType.Realm,
        level: castle,
        created_at: "0x1",
        troop_max_guard_count: 0,
        troop_max_explorer_count: 0,
        starting_troops_granted: false,
      },
      resources_packed: "0x0",
      metadata: { realm_id: 1, village_realm: 0, mine_kind: 0, deepest_depth: 0, has_wonder: false, order: 0 },
    },
  ],
  HomeAspect: [
    { game_id: gameId, home, aspect },
    { game_id: gameId, home: 999999, aspect },
  ],
  GameRelease: [{ game_id: gameId, release_id: 52, created_release_id: 52 }],
  RaceMember: [
    { game_id: gameId, entity_id: home, ...race },
    { game_id: gameId, entity_id: 999999, glory: "0", contribution: "211260" },
  ],
  Achievement: achievements.map((counted) => ({ game_id: gameId, entity_id: home, ...counted })),
  VeilBoss: [
    {
      game_id: gameId,
      structure_id: home,
      epoch: "0",
      kind: "Hydra",
      points: 12,
      troops_counted: "0",
      site_id: "0",
      beaten: bossBeaten,
    },
  ],
  PackClaimed: claimed.map((pack_id) => ({ game_id: gameId, account: player, pack_id, claimed: true })),
  BoonPackClaimed: boonsClaimed.map((day) => ({
    game_id: gameId,
    account: player,
    pack_id: "Boon",
    day: String(day),
    claimed: true,
  })),
  AccountPackClaimed: giftReceived ? [{ account: player, pack_id: "FirstPurchaseGift", claimed: true }] : [],
  GameRegistry: [
    gameRegistryRow({
      game_id: gameId,
      start_main_at: String(startsAt),
      end_at: String(endsAt),
      scheduled_end_at: String(endsAt),
    }),
  ],
  SliceRules: [{ ...release.definition.rules, game_id: gameId, day_unit_seconds: dayUnit }],
  BoonDay: boonDays.map((day) => ({ game_id: gameId, aspect, day: String(day), boon: "Hunter", banes: [] })),
});

export const momentSnapshot = (sample: MomentRows, { searchParams }: URL) => {
  const rows = momentRows(sample);
  return {
    confirmed_block: 1,
    game_id: String(sample.gameId),
    models: (searchParams.get("models") ?? "").split(",").map((model) => ({
      model,
      rows: (rows[model as NativeModelName] ?? []).map((value, at) => ({ key: `0x${at + 1}`, value })),
    })),
  };
};
