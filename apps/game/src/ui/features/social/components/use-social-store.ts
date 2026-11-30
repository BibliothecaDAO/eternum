import { ContractAddress, PlayerInfo } from "@bibliothecadao/types";
import { create } from "zustand";

interface SocialState {
  isExpanded: boolean;
  selectedPlayer: ContractAddress;
  playerInfo: PlayerInfo[];

  setIsExpanded: (expanded: boolean) => void;
  setSelectedPlayer: (player: ContractAddress) => void;
  setPlayerInfo: (info: PlayerInfo[]) => void;
}

export const useSocialStore = create<SocialState>((set) => ({
  isExpanded: false,
  selectedPlayer: 0n as ContractAddress,
  playerInfo: [],

  setIsExpanded: (expanded) => set({ isExpanded: expanded }),
  setSelectedPlayer: (player) => set({ selectedPlayer: player }),
  setPlayerInfo: (info) => set({ playerInfo: info }),
}));
