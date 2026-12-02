import { PlayerList, type PlayerCustom } from "./player-list";
import { isViewerOwner } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { ContractAddress, PlayerInfo } from "@bibliothecadao/types";
import { useMemo } from "react";

export const PlayersPanel = ({
  players,
  viewPlayerInfo,
  focusOwnPlayer = false,
}: {
  players: PlayerInfo[];
  focusOwnPlayer?: boolean;
  viewPlayerInfo: (playerAddress: ContractAddress) => void;
}) => {
  const {
    account: { account },
  } = useGame();

  const listedPlayers: PlayerCustom[] = useMemo(
    () =>
      players
        .filter((player) => player.address !== 0n)
        .map((player) => ({
          ...player,
          isUser: isViewerOwner(player.address, ContractAddress(account.address)),
        })),
    [account.address, players],
  );

  return (
    <div className="flex flex-col p-2">
      <PlayerList players={listedPlayers} focusOwnPlayer={focusOwnPlayer} viewPlayerInfo={viewPlayerInfo} />
    </div>
  );
};
