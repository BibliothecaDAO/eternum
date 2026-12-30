import { words } from "@/ui/design-system/kit/words";
import { image, row, stack, text } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const ROW = 24;

export const mapLabelSamples: PartSamples = ({ kit, look, iconUrl, pictureUrl }) => {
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
    kit.mapLabel.tag([count], { tint: "good", height: 18, plate: "washed", sidePad: 4 }),
    kit.mapLabel.tag([count], { tint: "bad", height: 18, plate: "washed", sidePad: 4 }),
    kit.mapLabel.tag([count], { tint: "lineStrong", height: 24, plate: "dark", sidePad: 7 }),
    kit.mapLabel.opened([plateRow], { tint: "good", height: ROW }),
    kit.mapLabel.opened([plateRow], { tint: "good", height: ROW, selected: true }),
    kit.mapLabel.unit({
      iconUrl,
      tint: tone.bad,
      total: "1,498",
      combat: { iconUrl, label: words.combatMark.blade },
      crest: { iconUrl, aspect: 1 },
    }),
    kit.mapLabel.garrison({ iconUrl, tint: tone.good, total: "1,498", guards: 4 }),
    ...([3, null] as const).map((aspect) =>
      kit.mapLabel.landmark({
        signUrl: iconUrl,
        word: "A place",
        figure: "1,250",
        column: ["1,250", "100,000"],
        aspect,
        mine: "You",
        width: 120,
        phone: aspect === null,
        label: "A place, 1,250",
        press: () => {},
      }),
    ),
    kit.mapLabel.message([count]),
    kit.mapLabel.refusal("1,498"),
    stack([kit.mapLabel.pickedGlow(64), image(pictureUrl, 42, { offset: [11, 0] })], {
      width: 64,
      height: 42,
    }),
  ];
};
