import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { drawPart } from "@/testing/drawn-part";
import { FigureRoll } from "@/three/ui/figure-roll";
import { hudLook } from "@/three/ui/hud-look";
import { type GameClientSetup, nativeOathConstants as oathIds } from "@bibliothecadao/eternum/game-client";

import { transferArmies } from "../army/transfer-fixture";
import { useDockArmies } from "../hud/dock-armies";
import { useTrayView } from "./use-tray-view";

const ARMY = 201;
const OPEN_ARMY = vi.fn();
const LOOK = hudLook("frontier", true);

afterEach(() => useUIStore.setState((ui) => ({ entityActions: { ...ui.entityActions, selectedEntityId: null } })));

const trayWith = (oaths: number) => {
  const store = transferArmies();
  const progress = store.require("ArmyProgress", { game_id: 1, explorer_id: ARMY });
  store.applyFacts([
    {
      model: "ArmyProgress",
      key: store.wireKeyOf("ArmyProgress", progress)!,
      value: { ...progress, explorer_id: String(ARMY), oath_slots: 1, oaths },
    },
  ] as never);
  useUIStore.setState((ui) => ({
    isSpectating: false,
    entityActions: { ...ui.entityActions, selectedEntityId: ARMY },
  }));
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const read = vi.fn<(draw: ReturnType<typeof useTrayView>) => void>();
  const Tray = () => {
    read(useTrayView(true, useDockArmies(realm), OPEN_ARMY, undefined));
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <GameProvider
        value={{ store } as unknown as GameClientSetup}
        account={{ address: "0x111", account: { address: "0x111" } } as never}
      >
        <Tray />
      </GameProvider>,
    ),
  );
  const { surface, clear } = drawPart(
    LOOK,
    read.mock.lastCall![0]!(LOOK, new FigureRoll(() => true), 360, 600) as never,
  );
  const told = {
    army: surface.querySelector("[data-picked-army]") !== null,
    oaths: surface.querySelector("[data-oath-slots]") !== null,
  };
  clear();
  act(() => root.unmount());
  return told;
};

it("tells a picked army's Oaths once it holds its first", () => {
  expect(trayWith(0)).toEqual({ army: true, oaths: false });
  expect(trayWith(1 << (oathIds.POWER - 1))).toEqual({ army: true, oaths: true });
});
