import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiColor, type UiRing } from "@/three/ui/ui-node";
import type { WordsFace } from "@/three/world-words";
import { iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import type { ResourcesIds } from "@bibliothecadao/types";

type HoveredBuilding =
  | {
      kind: "resource";
      buildingName: string;
      resourceId: ResourcesIds;
      resourceName: string;
      isActive: boolean;
    }
  | {
      kind: "building";
      buildingName: string;
    };

const ICON = 20;

const productionRow = (
  { type, tone }: HudLook,
  { resourceName, isActive }: Extract<HoveredBuilding, { kind: "resource" }>,
): UiBox =>
  row(
    [
      text(`Producing ${resourceName}`, type.label, tone.ink),
      text("·", type.label, tone.ink),
      text(isActive ? "Active" : "Paused", type.labelStrong, isActive ? tone.good : tone.warn),
    ],
    { gap: 4 },
  );

const attributesOf = (building: HoveredBuilding): Record<string, string> => ({
  "data-label-type": "hex-hover",
  "data-kind": building.kind,
  "data-building-name": building.buildingName,
  ...(building.kind === "resource" && {
    "data-resource-id": String(building.resourceId),
    "data-status": building.isActive ? "active" : "paused",
  }),
});

export const hoveredBuildingFace =
  (building: HoveredBuilding): WordsFace =>
  (look) =>
    kitOf(look).panel({
      face: "strip",
      pad: [4, 12, 4, 12],
      attributes: attributesOf(building),
      body: [
        row(
          [
            building.kind === "resource" && image(iconUrl(resourceMeaning(building.resourceId)), ICON),
            column(
              [
                text(building.buildingName, look.type.strong, look.tone.ink),
                building.kind === "resource" && productionRow(look, building),
              ],
              { gap: 2 },
            ),
          ],
          { gap: 8, align: "center" },
        ),
      ],
    });

export const pausedFace: WordsFace = (look) =>
  kitOf(look).panel({
    face: "quiet",
    pad: [4, 8, 4, 8],
    attributes: { "data-label-type": "paused" },
    body: [text("Production paused", look.type.label, look.tone.warn)],
  });

const size = 48;
const circle = (width: number, thickness: number, color: UiColor): UiRing => ({
  kind: "ring",
  width,
  height: width,
  thickness,
  color,
  track: color,
  share: 1,
  offset: [(size - width) / 2, (size - width) / 2],
});
export const buildFace =
  (label: string, press: () => void, wantsLessMotion: () => boolean): WordsFace =>
  (look) => {
    const gold = [1, 0.84, 0.41, 1] as const;
    const dark = [0.18, 0.1, 0.04, 0.85] as const;
    const pulse = stack([circle(46, 3, dark), circle(45, 2, gold)], {
      width: size,
      height: size,
      view: () => {
        if (wantsLessMotion()) return null;
        const t = (performance.now() % 2000) / 2000;
        const scale = 0.7 + 0.3 * (1 - (1 - t) ** 2);
        const shift = ((1 - scale) * size) / 2;
        return { x: shift, y: shift, scale, strength: (1 - t) ** 1.5 };
      },
    });
    return kitOf(look).panel({
      face: "bare",
      label,
      press,
      voice: "click",
      attributes: { "data-build-plot": "" },
      body: [
        stack([pulse, circle(34, 5, dark), circle(32, 3, gold), circle(31, 1, [1, 0.97, 0.79, 1])], {
          width: size,
          height: size,
        }),
      ],
    });
  };
