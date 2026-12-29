import type { HudLook } from "@/three/ui/hud-look";
import { sizeWithin } from "@/three/ui/ui-layout";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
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

export const buildFace =
  (label: string, press: () => void): WordsFace =>
  (look, pointer) => {
    const kit = kitOf(look);
    const { element, ...button } = kit.button(label, press, {
      kind: "primary",
      iconUrl: iconUrl("build"),
      spoken: label,
    });
    const { width, height } = sizeWithin(button, Infinity);
    const arrow = (points: typeof pointer.points) => {
      const icon = kit.turnSign(points, look.tone.gold);
      return row([icon], {
        view: () => {
          if (pointer.points !== points) return null;
          const along = (at: number, length: number) =>
            Math.round(Math.max(0, Math.min(length - icon.width, at - icon.width / 2)));
          return {
            x: points === "left" ? -icon.width : points === "right" ? width : along(pointer.x, width),
            y: points === "up" ? -icon.width : points === "down" ? height : along(pointer.y, height),
            scale: 1,
          };
        },
      });
    };
    return stack([button, arrow("up"), arrow("down"), arrow("left"), arrow("right")], { width, height, element });
  };
