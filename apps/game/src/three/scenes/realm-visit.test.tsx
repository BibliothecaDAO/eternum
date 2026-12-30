import { BuildingType } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { GameProvider } from "@/hooks/context/game-context";
import { realmBoard } from "@/ui/features/frontier/build/build-fixture";
import { Meadow } from "@/ui/features/frontier/building/meadow";
import { visiting } from "./realm-visit";

it("keeps the Meadow camera on the pasture through a redraw and releases it on close", () => {
  const root = createRoot(document.createElement("div"));
  const { store, realm } = realmBoard();
  const plot = { category: BuildingType.Pasture, col: 9, row: 10 };
  const show = () =>
    act(() =>
      root.render(
        <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
          <Meadow realm={realm} leave={vi.fn()} from={plot} />
        </GameProvider>,
      ),
    );
  show();
  const camera = visiting;
  expect(camera).not.toBeNull();
  show();
  expect(visiting).toBe(camera);
  act(() => root.unmount());
  expect(visiting).toBeNull();
});
