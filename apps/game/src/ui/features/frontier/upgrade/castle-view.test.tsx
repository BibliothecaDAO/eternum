// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { MID_REALM } from "../research/progression-fixture";
import { readResearchTree } from "../research/research-tree";
import { CastleResearch } from "./castle-view";

it("names each of the castle's lore tiles on the tile itself, and opens the one pressed", () => {
  const castle = readResearchTree(MID_REALM).filter(({ branch }) => branch === "castle");
  const host = document.createElement("div");
  const root = createRoot(host);
  const onOpen = vi.fn();
  act(() => root.render(<CastleResearch nodes={castle} onOpen={onOpen} />));
  const tiles = [...host.querySelectorAll("[data-node]")];
  expect(tiles.map((tile) => tile.textContent)).toEqual(castle.map(({ name }) => name));
  act(() => tiles[1]!.querySelector("button")!.click());
  expect(onOpen).toHaveBeenCalledWith("shrine");
  act(() => root.unmount());
});
