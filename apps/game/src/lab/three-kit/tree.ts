import { row, text } from "@/three/ui/ui-node";

import type { PartSamples } from "./gallery";

export const treeSamples: PartSamples = ({ kit, look, width }) => {
  const said = (words: string) => text(words, look.type.label, look.tone.ink);
  const card = (words: string) =>
    kit.panel({ face: "panel", height: 40, align: "center", justify: "center", body: [said(words)] });
  return (["down", "across"] as const).map((direction) =>
    kit.tree({
      direction,
      width,
      ranks: [
        { key: "first", head: said("First"), state: "own" },
        { key: "second", head: said("Second"), state: "locked" },
      ],
      lanes: [
        { key: "left", head: said("Left") },
        { key: "right", head: said("Right") },
      ],
      lanesHead: said("Lanes"),
      cards: [
        { key: "a", rank: "first", lane: "left", card: card("Done") },
        { key: "b", rank: "second", lane: "left", card: card("Ready") },
        { key: "c", rank: "first", lane: "right", card: card("Done") },
        { key: "d", rank: "second", lane: "right", card: card("Locked") },
      ],
      links: [
        { from: "a", to: "b", state: "ready" },
        { from: "a", to: "c", state: "done" },
        { from: "c", to: "d", state: "locked" },
      ],
    }),
  );
};
