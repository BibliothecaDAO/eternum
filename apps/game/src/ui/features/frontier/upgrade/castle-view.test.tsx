import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";

import { MID_REALM } from "../research/progression-fixture";
import { readResearchTree } from "../research/research-tree";
import { CastleView } from "./castle-view";

it("names each of the castle's lore cards on the card itself, and opens the one pressed", () => {
  const castle = readResearchTree(MID_REALM).filter(({ branch }) => branch === "castle");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onLore = vi.fn();
  const side = { level: 1, art: "realm-1", plots: 18, wheatStore: 1, laborStore: 1, slots: 4, maxArmySize: 1 } as const;
  act(() =>
    root.render(
      <>
        <DrawnSheet />
        <CastleView
          now={side}
          laborRate="+1.7/min"
          lore={castle}
          upgrade={undefined}
          onLore={onLore}
          onClose={() => {}}
        />
      </>,
    ),
  );
  const cards = [...host.querySelectorAll<HTMLElement>("[data-node]")];
  expect(cards.map(seenText)).toEqual(castle.map(({ name }) => name));
  act(() => cards.find(({ dataset }) => dataset.node === "shrine")!.click());
  expect(onLore).toHaveBeenCalledWith("shrine");
  act(() => root.unmount());
  host.remove();
});
