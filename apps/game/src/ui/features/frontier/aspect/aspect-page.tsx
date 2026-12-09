import { useCallback, useEffect } from "react";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useFactView } from "@/hooks/use-fact-view";
import type { FactView } from "@/sync/fact-views";
import { useQuery } from "@/hooks/helpers/use-query";
import { readSealHolder } from "@/hooks/use-seal-holder";
import { openPlace } from "@/play/navigation/open-place";
import { useAllAspectRosters } from "@/shell/herald";
import { startRealmVisit } from "@/sync/active-game-client";
import { globalPlaces, type GloryIdentity, type GloryRow, nativeAspectRoster } from "@/shell/season-tab/glory-rows";
import { requireActiveGame } from "@/runtime/world";
import { requestLayerView } from "@/three/scenes/worldmap-layer-request";
import { HudNotice, HudPage, HudSkeleton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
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
import { ASPECT_EFFECT_MODELS, type AspectEffects, readAspectEffects } from "./aspect-effects";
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
      <HudPage label={words.seasonBoard.title} icon="crown" onClose={onClose}>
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
  if (unknown === undefined) return <HudNotice line={words.seasonBoard.noRace} />;
  if (failed) return <HudNotice tone="bad" line={words.seasonError} />;
  return <HudSkeleton rows={6} />;
}

function SeasonBoardPage({ board, game, onClose }: { board: RaceBoard; game: GameRef; onClose: () => void }) {
  const { isMapView } = useQuery();
  const home = useFrontierRealm();
  const served = useAllAspectRosters(game);
  const now = useNowSeconds();
  const select = useCallback(
    (store: NativeFactStore) => ({
      board: seasonBoard(board, identityIn(store, game.gameId, served), readAspectEffects(store, game.gameId, now)),
      goToDeep: goToDeepOf(store, board, home, canEnterDeepFrom(store, home), isMapView, onClose),
    }),
    [board, game.gameId, served, now, home, isMapView, onClose],
  );
  const shown = useNativeSelection(SEASON_BOARD_MODELS, select);
  return (
    <SeasonLeaderboard
      {...shown.board}
      names={namesOf(served)}
      goToDeep={shown.goToDeep}
      onVisit={(row) => visitPlayer(row, onClose)}
      onClose={onClose}
    />
  );
}

const SEASON_BOARD_MODELS = [
  "DeepRules",
  "RealmKnowledge",
  "SettlementRules",
  "Seal",
  ...ASPECT_EFFECT_MODELS,
] as const;

const identityIn = (store: NativeFactStore, gameId: number, served: ReturnType<typeof useAllAspectRosters>) => {
  const named = new Map(served.flatMap(({ data }) => data?.members ?? []).map((member) => [member.entity_id, member]));
  return (realm: bigint) => {
    const held = store.get("Structure", { game_id: gameId, entity_id: realm });
    return held
      ? {
          owner: `0x${held.owner.toString(16)}`,
          realm_id: Number(held.metadata.realm_id),
          ancient_seal: readSealHolder(store, gameId, held.owner),
        }
      : (named.get(realm.toString()) ?? null);
  };
};

const canEnterDeepFrom = (store: NativeFactStore, home: NativeRows["Structure"] | null) =>
  home !== null && realmLayers(store, home).includes("deep");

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
  return lock ? { refused: { reason: { kind: "failed", line: words.aspectPage.deepOpensAt(lock) } } } : undefined;
}

export function seasonBoard(
  board: RaceBoard,
  identityOf: (home: bigint) => GloryIdentity | null,
  effects: AspectEffects,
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
        effects: effects.get(aspectId) ?? [],
      };
    }),
    finishHeight: board.rules.stage_height * nativeRaceConstants.STAGE_COUNT,
    stages: nativeRaceConstants.STAGE_COUNT,
    result: board.result && { winner: board.result.winner === null ? null : aspectName(board.result.winner) },
    rosters: board.aspects.map(({ aspect, members }) => ({
      aspect: catalogAspectId(aspect),
      roster: nativeAspectRoster(members, identityOf, places),
    })),
    ownHome: board.own?.members.find((member) => member.mine)?.home.toString() ?? null,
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

function aspectName(id: number): string {
  const aspect = aspects.find((aspect) => aspect.id === id);
  if (!aspect) throw new Error(`Unknown race Aspect ${id}`);
  return aspect.name;
}
