import { row, text } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const ROW = 24;

export const mapLabelSamples: PartSamples = ({ kit, look, iconUrl }) => {
  const { tone, type } = look;
  const count = text("1,498", type.labelStrong, tone.ink);
  const plateRow = row([kit.mapName("Tamsin", "good"), kit.mapName("Niziz", "accent")], {
    height: ROW,
    gap: 6,
    align: "center",
  });
  return [
    kit.mapDisc({ iconUrl, tint: "good" }),
    kit.mapDisc({ iconUrl, tint: "bad", dashed: true }),
    kit.mapDisc({ iconUrl, tint: "good", selected: true }),
    kit.mapDisc({
      iconUrl,
      tint: "good",
      corners: [
        { ...kit.mapTag([], { tint: "good", height: 18, sidePad: 8 }), offset: [18, 16] },
        { ...kit.mapSeat("T", "good", "dark"), offset: [-4, -4] },
      ],
    }),
    kit.mapTag([count], { tint: "good", height: 18, washed: true, sidePad: 4 }),
    kit.mapTag([count], { tint: "bad", height: 18, washed: true, sidePad: 4 }),
    kit.mapPlate([plateRow], { tint: "good", height: ROW + 8 }),
    kit.mapPlate([plateRow], { tint: "good", height: ROW + 8, selected: true }),
  ];
};
