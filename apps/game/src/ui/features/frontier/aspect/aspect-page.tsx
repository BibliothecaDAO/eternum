import { useCallback, useEffect, useState } from "react";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { faceOf } from "@/launcher/season/player-face";
import { boardWords } from "@/launcher/season/race-parts";
import type { RosterRow } from "@/launcher/season/season-screen";
import { useNewsWindow } from "@/launcher/windows/news-card";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useFactView } from "@/hooks/use-fact-view";
import type { FactView } from "@/sync/fact-views";
import { useQuery } from "@/hooks/helpers/use-query";
import { readSealHolder } from "@/hooks/use-seal-holder";
import { openPlace } from "@/play/navigation/open-place";
import { useAllAspectRosters } from "@/shell/herald";
import { startRealmVisit } from "@/sync/active-game-client";
import {
  boardRows,
  globalPlaces,
  type GloryIdentity,
  type GloryRow,
  nativeAspectRoster,
  unnamedMembers,
} from "@/shell/season-tab/glory-rows";
import { requireActiveGame } from "@/runtime/world";
import { requestLayerView } from "@/three/scenes/worldmap-layer-request";
import { words } from "@/ui/design-system/kit/words";
import { configManager, Position } from "@bibliothecadao/eternum";
import {
  deepViewFor,
  RACE_MODELS,
  readRaceBoard,
  type NativeFactStore,
  type NativeRows,
  type RaceBoard,
} from "@bibliothecadao/eternum/game-client";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import { type AspectId, aspects, catalogAspectId } from "@bibliothecadao/types";
import { readFrontierRealm, useFrontierRealm } from "../frontier-home";
import { deepLockLine, realmLayers } from "../hud/map-layers";
import { ASPECT_EFFECT_MODELS, type AspectEffects, readAspectEffects } from "./aspect-effects";
import { altarFill, type AspectCardData } from "./aspect-status-model";
import { useFrameSheet } from "../use-frame-sheet";
import { type GoToDeep, seasonPage, type SeasonPageView, type UnnamedPlayers } from "./season-page-screen";

const raceBoardView: FactView<ReturnType<typeof readRaceBoard>> = {
  models: RACE_MODELS,
  read: (store, viewer) =>
    readRaceBoard(store, configManager.getActiveGameId(), readFrontierRealm(store, viewer)?.entity_id ?? null),
};

export const useAspectBoard = () => useFactView(raceBoardView);

export function FrontierAspectPage({ onClose }: { onClose: () => void }) {
  const reading = useAspectBoard();
  const board = reading.known?.race;
  if (!board) return <SeasonStandIn reading={reading} onClose={onClose} />;
  const { chainId, gameId } = requireActiveGame();
  return <SeasonBoardPage board={board} game={{ chainId, gameId }} onClose={onClose} />;
}

const isSnapshotLoading = (unknown: string) => /^INCOMPLETE_(?:ACTOR_)?SNAPSHOT\b/.test(unknown);

function SeasonStandIn({ reading: { unknown }, onClose }: { reading: { unknown?: string }; onClose: () => void }) {
  const failed = unknown !== undefined && !isSnapshotLoading(unknown);
  useEffect(() => {
    if (failed && import.meta.env.DEV) console.error(`Season board unreadable: ${unknown}`);
  }, [failed, unknown]);
  return (
    <SeasonFrame view={{ state: unknown === undefined ? "none" : failed ? "failed" : "loading" }} onClose={onClose} />
  );
}

function SeasonBoardPage({ board, game, onClose }: { board: RaceBoard; game: GameRef; onClose: () => void }) {
  const { isMapView } = useQuery();
  const home = useFrontierRealm();
  const served = useAllAspectRosters(game);
  const names = usePlayerNames();
  const now = useNowSeconds();
  const [shownBoard, setShownBoard] = useState<AspectId | 0>(0);
  const select = useCallback(
    (store: NativeFactStore) => ({
      board: seasonBoard(board, identityIn(store, game.gameId, served), readAspectEffects(store, game.gameId, now)),
      goToDeep: goToDeepOf(store, board, home, canEnterDeepFrom(store, home), isMapView, onClose),
    }),
    [board, game.gameId, served, now, home, isMapView, onClose],
  );
  const { board: race, goToDeep } = useNativeSelection(SEASON_BOARD_MODELS, select);
  const rosters = race.rosters.filter(({ aspect }) => shownBoard === 0 || aspect === shownBoard);
  return (
    <SeasonFrame
      view={{
        state: "race",
        cards: race.cards,
        result: race.result,
        board: shownBoard,
        note: null,
        roster: {
          state: "ready",
          ...rosterWords(shownBoard, rosters, race.cards.find(({ own }) => own)?.aspectId ?? null),
          rows: boardRows(rosters, race.ownHome).map((row) => rosterRow(row, names, onClose)),
        },
        unnamed: unnamedPlayers(unnamedMembers(rosters), served),
        goToDeep,
      }}
      chooseBoard={setShownBoard}
      onClose={onClose}
    />
  );
}

function SeasonFrame({
  view,
  chooseBoard = () => undefined,
  onClose,
}: {
  view: SeasonPageView;
  chooseBoard?: (aspect: AspectId | 0) => void;
  onClose: () => void;
}) {
  const news = useNewsWindow();
  useFrameSheet({
    label: words.seasonBoard.title,
    close: onClose,
    build: (space) => seasonPage(view, { close: onClose, chooseBoard, news }, space),
    place: "page",
    size: useHudLayout() === "desktop" ? "wide" : "tall",
  });
  return news.window;
}

const rosterRow = (row: GloryRow, names: ReturnType<typeof usePlayerNames>, onClose: () => void): RosterRow => {
  const { glory, aspect, ...rest } = row;
  return {
    ...rest,
    aspect: aspect ?? null,
    figures: [{ icon: "victory", value: glory, label: words.aspectPage.glory }],
    face: faceOf(names, row.owner),
    open: row.own ? undefined : () => visitPlayer(row, onClose),
  };
};

const rosterWords = (board: AspectId | 0, rosters: readonly { roster: { total: number } }[], own: AspectId | null) =>
  boardWords(
    board,
    rosters.reduce((sum, { roster }) => sum + roster.total, 0),
    own,
  );

const SEASON_BOARD_MODELS = ["DeepRules", "RealmResearch", "SettlementRules", "Seal", ...ASPECT_EFFECT_MODELS] as const;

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

function unnamedPlayers(count: number, served: ReturnType<typeof useAllAspectRosters>): UnnamedPlayers | null {
  if (count === 0) return null;
  const failed = served.filter((query) => query.isError);
  if (failed.length > 0) return { count, names: { retry: () => failed.forEach((query) => void query.refetch()) } };
  return served.some((query) => query.isPending) ? { count, names: "loading" } : null;
}

function goToDeepOf(
  store: NativeFactStore,
  board: RaceBoard,
  home: NativeRows["Structure"] | null,
  canEnterDeep: boolean,
  isMapView: boolean,
  onClose: () => void,
): GoToDeep | undefined {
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
) {
  const places = globalPlaces(board.aspects);
  return {
    cards: board.standings.map((row): AspectCardData => {
      const aspectId = catalogAspectId(row.aspect);
      const altar = board.altars?.[aspectId];
      return {
        aspectId,
        height: row.height,
        finishHeight: board.rules.height,
        members: board.aspects.find(({ aspect }) => aspect === row.aspect)?.members.length ?? null,
        own: row.aspect === board.own?.aspect,
        altar: altar ? altarFill(altar.minutes, altar.full) : null,
        effects: effects.get(aspectId) ?? [],
      };
    }),
    result: board.result && { winner: board.result.winner === null ? null : aspectName(board.result.winner) },
    rosters: board.aspects.map(({ aspect, members }) => ({
      aspect: catalogAspectId(aspect),
      roster: nativeAspectRoster(members, identityOf, places),
    })),
    ownHome: board.own?.members.find((member) => member.mine)?.home.toString() ?? null,
  };
}

function aspectName(id: number): string {
  const aspect = aspects.find((aspect) => aspect.id === id);
  if (!aspect) throw new Error(`Unknown race Aspect ${id}`);
  return aspect.name;
}
