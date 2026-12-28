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
    const { element, ...button } = kitOf(look).button(label, press, {
      kind: "primary",
      iconUrl: iconUrl("build"),
      spoken: label,
    });
    const size = 20;
    const arrow = (below: boolean) =>
      row([image(iconUrl(below ? "chevron-up" : "chevron-down"), size)], {
        view: () =>
          pointer.below === below
            ? {
                x: Math.round(Math.max(-buttonWidth, Math.min(buttonWidth, pointer.x))),
                y: below ? -size - (button.height ?? 0) : 0,
                scale: 1,
              }
            : null,
      });
    const buttonWidth = sizeWithin(button, Infinity).width / 2 - size / 2;
    return column([button, stack([arrow(false), arrow(true)], { width: size, height: size })], {
      align: "center",
      element,
    });
  };
