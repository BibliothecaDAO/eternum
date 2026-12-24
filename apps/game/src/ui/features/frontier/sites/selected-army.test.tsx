import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { deepScenario } from "@/lab/game/deep-scenario";
import { onChainClock } from "@/testing/chain-clock";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { setBlockTimestampSource } from "@bibliothecadao/eternum";
import { getNeighborHexes } from "@bibliothecadao/types";
import { deepArmyPoison, type GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { TRANSFER_TAPPED, transferArmies } from "../army/transfer-fixture";
import { useOnlyOwnArmyBeside, useSelectedOwnArmy } from "./selected-army";

afterEach(() => {
  setBlockTimestampSource(null);
  useUIStore.getState().selectOnMap(null);
});

const Troops = () => <output>{String(useSelectedOwnArmy()?.army.troops.count)}</output>;

it("drains the picked Deep army at each army tick with no fact changing", () => {
  const { store, player, startsAt } = deepScenario();
  onChainClock(startsAt);
  useAccountStore.setState({ account: { address: player } as never });
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: player } as never}>
        <Troops />
      </GameProvider>,
    ),
  );
  act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: SPIRE_ARMY, tile: null }));
  const before = BigInt(host.textContent!);
  const tickSeconds = Number(store.require("SliceRules", { game_id: 1 }).tick_config.armies_tick_in_seconds);
  const loss = deepArmyPoison(store, { game_id: 1, explorer_id: SPIRE_ARMY });

  act(() => {
    onChainClock(startsAt + tickSeconds);
    store.setSnapshot({ gameId: 1, complete: true, actor: player, timestamp: startsAt + tickSeconds });
    useBlockTimestampStore.getState().tick();
  });

  expect(BigInt(host.textContent!)).toBe(before - loss);
  act(() => root.unmount());
});

it("finds the only own army beside a tile, and none where two stand or the tile is out of their reach", () => {
  const store = transferArmies();
  onChainClock(350);
  useAccountStore.setState({ account: { address: 0x111n } as never });
  useUIStore.setState({ isSpectating: false });
  const besideAt = (tile: { col: number; row: number }) => {
    const read = vi.fn<(found: ReturnType<typeof useOnlyOwnArmyBeside>) => void>();
    const at = { ...tile, alt: false };
    const Beside = () => {
      read(useOnlyOwnArmyBeside(at));
      return null;
    };
    const root = createRoot(document.createElement("div"));
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{} as never}>
          <Beside />
        </GameProvider>,
      ),
    );
    act(() => root.unmount());
    return read.mock.lastCall![0]?.army.explorer_id;
  };
  const besideFirst = getNeighborHexes(41, 2).map(({ col, row }) => `${col},${row}`);
  const besideSecond = getNeighborHexes(TRANSFER_TAPPED.col, TRANSFER_TAPPED.row).map(
    ({ col, row }) => `${col},${row}`,
  );
  const both = besideFirst.find((hex) => besideSecond.includes(hex))!;
  const [col, row] = both.split(",").map(Number);
  expect(besideAt({ col: 41, row: 2 })).toBe(202n);
  expect(besideAt({ col: col!, row: row! })).toBeUndefined();
  expect(besideAt({ col: 60, row: 60 })).toBeUndefined();
});
