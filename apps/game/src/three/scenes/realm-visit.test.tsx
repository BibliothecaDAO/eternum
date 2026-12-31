import { BuildingType } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { GameProvider } from "@/hooks/context/game-context";
import { realmBoard } from "@/ui/features/frontier/build/build-fixture";
import { buttonSeen, DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { words } from "@/ui/design-system/kit/words";
import { buildingName } from "@/ui/features/frontier/build/building-names";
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

it.each(["button", "Escape"])("returns from the pasture with %s", (action) => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const { store, realm } = realmBoard();
  const plot = { category: BuildingType.Pasture, col: 9, row: 10 };
  const leave = vi.fn(() => root.render(null));
  act(() =>
    root.render(
      <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
        <DrawnSheet place="visit" />
        <Meadow realm={realm} leave={leave} from={plot} />
      </GameProvider>,
    ),
  );
  const back = buttonSeen(host, words.backTo(buildingName(plot.category)))!;
  expect(back.disabled).toBe(false);
  act(() => {
    if (action === "button") back.click();
    else window.dispatchEvent(new KeyboardEvent("keydown", { key: action }));
  });
  expect(leave).toHaveBeenCalledTimes(1);
  expect(visiting).toBeNull();
  act(() => root.unmount());
});
