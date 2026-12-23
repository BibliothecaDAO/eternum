import { gloryTiers } from "@bibliothecadao/types";

import { row, text } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const ROW = 24;

export const mapLabelSamples: PartSamples = ({ kit, look, iconUrl }) => {
  const { tone, type } = look;
  const count = text("1,498", type.labelStrong, tone.ink);
  const plateRow = row([kit.mapLabel.name("Tamsin", "good"), kit.mapLabel.name("Niziz", "accent")], {
    height: ROW,
    gap: 6,
    align: "center",
  });
  return [
    kit.mapLabel.disc({ iconUrl, side: "own", tint: "good" }),
    kit.mapLabel.disc({ iconUrl, side: "ally", tint: "good" }),
    kit.mapLabel.disc({ iconUrl, side: "foe", tint: "bad" }),
    kit.mapLabel.tag([count], { side: "own", tint: "good", height: 24, sidePad: 10 }),
    kit.mapLabel.tag([count], { side: "ally", tint: "good", height: 24, sidePad: 10 }),
    kit.mapLabel.tag([count], { side: "foe", tint: "bad", height: 24, sidePad: 10 }),
    kit.mapLabel.disc({ iconUrl, tint: "good" }),
    kit.mapLabel.disc({ iconUrl, tint: "bad", dashed: true }),
    kit.mapLabel.disc({ iconUrl, tint: "good", selected: true }),
    kit.mapLabel.disc({
      iconUrl,
      tint: "good",
      corners: [
        { ...kit.mapLabel.tag([], { tint: "good", height: 18, sidePad: 8 }), offset: [22, 20] },
        { ...kit.mapLabel.seat("T", "good", "dark"), offset: [-4, -4] },
      ],
    }),
    kit.mapLabel.tag([count], { tint: "good", height: 18, washed: true, sidePad: 4 }),
    kit.mapLabel.tag([count], { tint: "bad", height: 18, washed: true, sidePad: 4 }),
    kit.mapLabel.opened([plateRow], { tint: "good", height: ROW + 8 }),
    ...gloryTiers.map(({ id }) =>
      kit.mapLabel.opened(
        [
          row([kit.mapLabel.name("Tamsin", "good", id), text("›", type.strong, tone.muted)], {
            height: ROW,
            gap: 6,
            align: "center",
          }),
        ],
        { tint: "good", height: ROW + 8 },
      ),
    ),
    kit.mapLabel.opened([plateRow], { tint: "good", height: ROW + 8, selected: true }),
  ];
};
