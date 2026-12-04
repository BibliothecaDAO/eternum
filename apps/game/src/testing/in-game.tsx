import type { ReactNode } from "react";
import type { GameClientSetup, NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { GameProvider } from "@/hooks/context/game-context";

export const InGame = ({
  store,
  systemCalls,
  player = "0x111",
  children,
}: {
  store: NativeFactStore;
  systemCalls?: Partial<GameClientSetup["systemCalls"]>;
  player?: string;
  children: ReactNode;
}) => (
  <GameProvider value={{ store, systemCalls } as GameClientSetup} account={{ address: player } as never}>
    {children}
  </GameProvider>
);
