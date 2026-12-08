import { useLayout } from "@/shell/frame/layout";
import { useResolvedWorldGameMode } from "@/config/game-modes/use-game-mode-config";
import { useFactView } from "@/hooks/use-fact-view";
import { usePlayerNames, usePlayers } from "@/hooks/use-player-profile";
import { gameStructuresView, settlementPlayersView } from "@/sync/fact-views";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { filterPlayersByBlitzSettlement } from "@/services/blitz/blitz-settlement-players";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { HudTabs, HudWindow } from "@/ui/design-system/kit/hud-elements";
import { getPlayerInfo } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { ContractAddress, StructureType } from "@bibliothecadao/types";

import { useCallback, useEffect, useMemo } from "react";
import { PlayersPanel } from "../player/players-panel";
import { PlayerId } from "./player-id";
import { useSocialStore } from "./use-social-store";
import { PLAYERS_WORDS } from "@/ui/design-system/kit/words";

type PlayerStructureCounts = {
  banks: number;
  mines: number;
  realms: number;
  hyperstructures: number;
  villages: number;
};

const countStructuresByOwner = (structures: NativeRows["Structure"][]) =>
  structures.reduce<Map<bigint, PlayerStructureCounts>>((countsByOwner, structure) => {
    const counts = countsByOwner.get(structure.owner) ?? {
      banks: 0,
      mines: 0,
      realms: 0,
      hyperstructures: 0,
      villages: 0,
    };
    if (structure.base.category === StructureType.Realm) counts.realms += 1;
    if (structure.base.category === StructureType.Hyperstructure) counts.hyperstructures += 1;
    if (structure.base.category === StructureType.Bank) counts.banks += 1;
    if (structure.base.category === StructureType.Mine) counts.mines += 1;
    if (structure.base.category === StructureType.Village) counts.villages += 1;
    countsByOwner.set(structure.owner, counts);
    return countsByOwner;
  }, new Map());

export const LEADERBOARD_POPOVER_ID = "leaderboard";

/** The leaderboard hangs from the top centre as a HUD window as large as its table and rows, draggable by its bar. */
export const LeaderboardSurface = () => (
  <HudWindow
    title={PLAYERS_WORDS.title}
    icon="person"
    size="fit"
    onClose={() => usePopoverStore.getState().close(LEADERBOARD_POPOVER_ID)}
  >
    <SocialBoard focusOwnPlayer />
  </HudWindow>
);

/**
 * The social board: players and tribes tabs with the expandable player / tribe detail column. It
 * renders inside the identity chip's popover; its world-slice subscriptions exist only while that is open.
 */
const SocialBoard = ({ focusOwnPlayer = false }: { focusOwnPlayer?: boolean }) => {
  const {
    account: { account },
    setup: { store },
  } = useGame();

  const isExpanded = useSocialStore((state) => state.isExpanded);
  const selectedPlayer = useSocialStore((state) => state.selectedPlayer);
  const playerInfo = useSocialStore((state) => state.playerInfo);
  const setIsExpanded = useSocialStore((state) => state.setIsExpanded);
  const setSelectedPlayer = useSocialStore((state) => state.setSelectedPlayer);
  const setPlayerInfo = useSocialStore((state) => state.setPlayerInfo);

  const phone = useLayout() === "phone";
  const resolvedWorldMode = useResolvedWorldGameMode();
  const isBlitzMode = resolvedWorldMode === "blitz";

  // The world slices are the subscription: the bridge publishes each once per ingest slice, already active-game scoped.
  const allPlayers = usePlayers();
  const names = usePlayerNames();
  const blitzSettlementPlayerAddresses = useFactView(settlementPlayersView);
  const structures = useFactView(gameStructuresView);
  const players = useMemo(
    () => (isBlitzMode ? filterPlayersByBlitzSettlement(allPlayers, blitzSettlementPlayerAddresses) : allPlayers),
    [allPlayers, blitzSettlementPlayerAddresses, isBlitzMode],
  );
  const playerStructureCountsMap = useMemo(() => countStructuresByOwner(structures), [structures]);

  useEffect(() => {
    setPlayerInfo(
      getPlayerInfo(players, ContractAddress(account.address), playerStructureCountsMap, store, names.text),
    );
  }, [players, account.address, playerStructureCountsMap, store, setPlayerInfo, names]);

  const viewPlayerInfo = useCallback(
    (playerAddress: ContractAddress) => {
      if (selectedPlayer === playerAddress) {
        setIsExpanded(!isExpanded);
      } else {
        setSelectedPlayer(playerAddress);
        setIsExpanded(true);
      }
    },
    [selectedPlayer, isExpanded, setSelectedPlayer, setIsExpanded],
  );

  const expanded = isExpanded ? <PlayerId selectedPlayer={selectedPlayer} /> : null;
  const pressTab = () => {
    setIsExpanded(false);
    setSelectedPlayer(0n);
  };
  const body =
    phone && expanded ? (
      expanded
    ) : (
      <PlayersPanel players={playerInfo} viewPlayerInfo={viewPlayerInfo} focusOwnPlayer={focusOwnPlayer} />
    );

  return (
    <div className="flex max-w-full">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <HudTabs tabs={[{ key: "Players", label: PLAYERS_WORDS.title }]} value="Players" onChange={pressTab} />
        <div className="flex-1 overflow-hidden">{body}</div>
      </div>
      {!phone && expanded && <div className="w-96 shrink-0 border-l border-hud-divider">{expanded}</div>}
    </div>
  );
};
