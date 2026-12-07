import { useEffect } from "react";
import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { useFactView } from "@/hooks/use-fact-view";
import type { FactView } from "@/sync/fact-views";
import { useQuery } from "@/hooks/helpers/use-query";
import { readSealHolder } from "@/hooks/use-seal-holder";
import { openPlace } from "@/play/navigation/open-place";
import { useAllAspectRosters } from "@/shell/herald";
import { startRealmVisit } from "@/sync/active-game-client";
import {
  globalPlaces,
  type GloryIdentity,
  type GloryRow,
  nativeAspectRoster,
  nativeMember,
  type OwnGloryRow,
} from "@/shell/season-tab/glory-rows";
import { requireActiveGame } from "@/runtime/world";
import { requestLayerView } from "@/three/scenes/worldmap-layer-request";
import { HudNotice, HudPage, HudSkeleton } from "@/ui/design-system/kit/hud-elements";
import { ASPECT_PAGE_WORDS, SEASON_BOARD_WORDS, SEASON_ERROR } from "@/ui/design-system/kit/words";
import { configManager, Position } from "@bibliothecadao/eternum";
import {
  deepViewFor,
  RACE_MODELS,
  readRaceBoard,
  nativeRaceConstants,
  type NativeFactStore,
  type NativeRows,
  type RaceBoard,
} from "@bibliothecadao/eternum/game-client";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import {
  aspectLordsWorth,
  raceFinishers,
  aspectRewardShare,
  aspects,
  catalogAspectId,
  sharesAspectReward,
} from "@bibliothecadao/types";
import { readFrontierRealm, useFrontierRealm } from "../frontier-home";
import { deepLockLine, realmLayers } from "../hud/map-layers";
import { SeasonLeaderboard, type SeasonLeaderboardProps } from "./season-leaderboard";

const raceBoardView: FactView<ReturnType<typeof readRaceBoard>> = {
  models: RACE_MODELS,
  read: (store, viewer) =>
    readRaceBoard(store, configManager.getActiveGameId(), readFrontierRealm(store, viewer)?.entity_id ?? null),
};

export const useAspectBoard = () => useFactView(raceBoardView);

export function FrontierAspectPage({ onClose }: { onClose: () => void }) {
  const reading = useAspectBoard();
  const board = reading.known?.race;
  if (!board)
    return (
      <HudPage label={SEASON_BOARD_WORDS.title} icon="crown" onClose={onClose}>
        <div data-season-reading={reading.unknown ?? "no race"}>
          <SeasonBoardHold unknown={reading.unknown} />
        </div>
      </HudPage>
    );
  const { chainId, gameId } = requireActiveGame();
  return <SeasonBoardPage board={board} game={{ chainId, gameId }} onClose={onClose} />;
}

const isSnapshotLoading = (unknown: string) => /^INCOMPLETE_(?:ACTOR_)?SNAPSHOT\b/.test(unknown);

function SeasonBoardHold({ unknown }: { unknown: string | undefined }) {
  const failed = unknown !== undefined && !isSnapshotLoading(unknown);
  useEffect(() => {
    if (failed && import.meta.env.DEV) console.error(`Season board unreadable: ${unknown}`);
  }, [failed, unknown]);
  if (unknown === undefined) return <HudNotice line={SEASON_BOARD_WORDS.noRace} />;
  if (failed) return <HudNotice tone="bad" line={SEASON_ERROR} />;
  return <HudSkeleton rows={6} />;
}

function SeasonBoardPage({ board, game, onClose }: { board: RaceBoard; game: GameRef; onClose: () => void }) {
  const { setup } = useGame();
  const { isMapView } = useQuery();
  const home = useFrontierRealm();
  const served = useAllAspectRosters(game);
  useNativeRevision(["DeepRules", "RealmKnowledge", "SettlementRules", "Seal"]);
  const named = new Map(served.flatMap(({ data }) => data?.members ?? []).map((member) => [member.entity_id, member]));
  const identityOf = (realm: bigint) => {
    const held = setup.store.get("Structure", { game_id: game.gameId, entity_id: realm });
    return held
      ? {
          owner: `0x${held.owner.toString(16)}`,
          realm_id: Number(held.metadata.realm_id),
          ancient_seal: readSealHolder(setup.store, game.gameId, held.owner),
        }
      : (named.get(realm.toString()) ?? null);
  };
  const canEnterDeep = home !== null && realmLayers(setup.store, home).includes("deep");
  return (
    <SeasonLeaderboard
      {...seasonBoard(board, identityOf)}
      names={namesOf(served)}
      goToDeep={goToDeepOf(setup.store, board, home, canEnterDeep, isMapView, onClose)}
      onVisit={(row) => visitPlayer(row, onClose)}
      onClose={onClose}
    />
  );
}

function visitPlayer(row: GloryRow, onClose: () => void): void {
  startRealmVisit({ player: row.owner, structureId: Number(row.key), opensOn: "map" });
  onClose();
}

function namesOf(served: ReturnType<typeof useAllAspectRosters>): SeasonLeaderboardProps["names"] {
  if (served.some((query) => query.isError))
    return {
      retry: () => {
        for (const query of served) if (query.isError) void query.refetch();
      },
    };
  return served.some((query) => query.isPending) ? "loading" : "ready";
}

function goToDeepOf(
  store: NativeFactStore,
  board: RaceBoard,
  home: NativeRows["Structure"] | null,
  canEnterDeep: boolean,
  isMapView: boolean,
  onClose: () => void,
): SeasonLeaderboardProps["goToDeep"] {
  const gameId = configManager.getActiveGameId();
  const settlementRules = store.get("SettlementRules", { game_id: gameId });
  if (board.result !== null || configManager.isGameOver() || home === null || !settlementRules) return undefined;
  if (canEnterDeep)
    return {
      go: () => {
        const target = deepViewFor(store, gameId, home.entity_id, settlementRules.spacing);
        if (isMapView) requestLayerView(target);
        else openPlace("map", Position.fromContract({ x: target.col, y: target.row }));
        onClose();
      },
    };
  const lock = deepLockLine(store, home);
  return lock ? { refused: { reason: { kind: "failed", line: ASPECT_PAGE_WORDS.deepOpensAt(lock) } } } : undefined;
}

export function seasonBoard(
  board: RaceBoard,
  identityOf: (home: bigint) => GloryIdentity | null,
): Omit<SeasonLeaderboardProps, "onClose" | "goToDeep" | "names" | "onVisit"> {
  const finishers = raceFinishers(board.standings, board.result?.winner ?? null);
  const pools = new Map(
    board.standings.map((row) => [
      row.aspect,
      aspectLordsWorth(row.height, finishers.includes(row.aspect) ? finishers.length : 0),
    ]),
  );
  const places = globalPlaces(board.aspects);
  return {
    race: board.standings.map((row) => {
      const aspectId = catalogAspectId(row.aspect);
      return {
        aspectId,
        rank: row.rank,
        height: row.height,
        pool: pools.get(row.aspect)!,
        own: row.aspect === board.own?.aspect,
        altar: board.altars?.[aspectId] ?? null,
      };
    }),
    finishHeight: board.rules.stage_height * nativeRaceConstants.STAGE_COUNT,
    stages: nativeRaceConstants.STAGE_COUNT,
    result: board.result && { winner: board.result.winner === null ? null : aspectName(board.result.winner) },
    rosters: board.aspects.map(({ aspect, members }) => ({
      aspect: catalogAspectId(aspect),
      roster: nativeAspectRoster(members, identityOf, places),
    })),
    own: board.own && ownRowOf(board.own, identityOf, places),
    estimates: estimatedLords(board, pools),
  };
}

function estimatedLords(board: RaceBoard, pools: ReadonlyMap<number, number>): Map<string, number> {
  const estimates = new Map<string, number>();
  for (const { aspect, members } of board.aspects) {
    const pool = BigInt(pools.get(aspect) ?? 0);
    const shared = members
      .filter((member) => sharesAspectReward(member.glory))
      .reduce((sum, member) => sum + member.glory, 0n);
    for (const member of members)
      estimates.set(
        member.home.toString(),
        sharesAspectReward(member.glory) ? Number(aspectRewardShare(pool, member.glory, shared)) : 0,
      );
  }
  return estimates;
}

function ownRowOf(
  own: NonNullable<RaceBoard["own"]>,
  identityOf: (home: bigint) => GloryIdentity | null,
  places: ReadonlyMap<bigint, number>,
): OwnGloryRow | null {
  const aspectPlace = own.members.findIndex((member) => member.mine);
  const mine = own.members[aspectPlace];
  const place = mine && places.get(mine.home);
  const member = mine && nativeMember(aspectPlace + 1, mine, identityOf);
  return member && place ? { aspect: catalogAspectId(own.aspect), member, place } : null;
}

function aspectName(id: number): string {
  const aspect = aspects.find((aspect) => aspect.id === id);
  if (!aspect) throw new Error(`Unknown race Aspect ${id}`);
  return aspect.name;
}
