import { holdsWonder } from "@bibliothecadao/eternum";
import type { NativeFactChange, NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";

export interface RealmDrawingView {
  gameId: number;
  realmId: bigint;
  store: NativeFactStore;
  hexes: ReadonlySet<string>;
}

export interface PlotChange {
  innerCol: number;
  innerRow: number;
  buildingType?: number;
}
type DrawingChange = "grid" | "looks" | { level: number } | PlotChange;
type DrawingRules = {
  [M in NativeFactChange["model"]]?: (
    view: RealmDrawingView,
    current?: NativeRows[M],
    previous?: NativeRows[M],
  ) => DrawingChange | undefined;
};

const shownStructure = ({ store, gameId, realmId }: RealmDrawingView) =>
  store.get("Structure", { game_id: gameId, entity_id: realmId });

const onBoard = (
  { gameId, realmId }: RealmDrawingView,
  row?: Pick<NativeRows["Building"], "game_id" | "structure_id">,
) => row?.game_id === gameId && row.structure_id === realmId;

const gameRulesChanged = (
  { gameId }: RealmDrawingView,
  current?: { game_id: number },
  previous?: { game_id: number },
) => ((current ?? previous)?.game_id === gameId ? "grid" : undefined);

export const realmDrawingRules: DrawingRules = {
  SliceRules: gameRulesChanged,
  SettlementRules: gameRulesChanged,
  DeepRules: gameRulesChanged,
  Building(view, current, previous) {
    const row = current ?? previous;
    if (row && onBoard(view, row))
      return { innerCol: row.inner_col, innerRow: row.inner_row, buildingType: current?.category };
  },
  BuildingFacing(view, current, previous) {
    if (onBoard(view, current ?? previous) && current?.facing !== previous?.facing) return "looks";
  },
  RealmResearch(view, current, previous) {
    if (onBoard(view, current ?? previous) && current?.level !== previous?.level) return "looks";
  },
  Structure({ gameId, realmId }, current, previous) {
    if (current?.game_id !== gameId || current.entity_id !== realmId) return;
    if (current.base.level !== previous?.base.level) return { level: current.base.level };
    if (
      current.owner !== previous.owner ||
      current.metadata.order !== previous.metadata.order ||
      holdsWonder(current) !== holdsWonder(previous) ||
      current.metadata.mine_kind !== previous.metadata.mine_kind
    )
      return "grid";
  },
  RealmSkin({ gameId, realmId }, current, previous) {
    const row = current ?? previous;
    if (row?.game_id === gameId && row.entity_id === realmId && current?.family !== previous?.family) return "grid";
  },
  HomeAspect({ gameId, realmId }, current, previous) {
    const row = current ?? previous;
    if (row?.game_id === gameId && row.home === realmId && current?.aspect !== previous?.aspect) return "grid";
  },
  EquippedSkin(view, current, previous) {
    const row = current ?? previous;
    if (row && current?.skin !== previous?.skin && shownStructure(view)?.owner === row.account) return "grid";
  },
  AccountSkin(view, current, previous) {
    const row = current ?? previous;
    if (row && current?.held !== previous?.held && shownStructure(view)?.owner === row.account) return "grid";
  },
  GameRegistry({ gameId }, current, previous) {
    if ((current ?? previous)?.game_id === gameId && current?.dev_mode_on !== previous?.dev_mode_on) return "grid";
  },
  MineKindConfig(view, current, previous) {
    const row = current ?? previous;
    if (
      row?.game_id === view.gameId &&
      row.kind === shownStructure(view)?.metadata.mine_kind &&
      current?.building_category !== previous?.building_category
    )
      return "grid";
  },
  TileOpt({ hexes, gameId }, current, previous) {
    const row = current ?? previous;
    if (row?.game_id === gameId && !row.alt && current?.data !== previous?.data && hexes.has(`${row.col},${row.row}`))
      return "grid";
  },
};
