import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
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
    kitOf(look).plate(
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
        {
          gap: 8,
          pad: [6, 10, 6, 10],
          align: "center",
          element: { tag: "div", attributes: attributesOf(building) },
        },
      ),
      { face: "quiet" },
    );

export const pausedFace: WordsFace = (look) =>
  kitOf(look).plate(
    row([text("Production paused", look.type.label, look.tone.warn)], {
      pad: [4, 8, 4, 8],
      element: { tag: "div", attributes: { "data-label-type": "paused" } },
    }),
    { face: "quiet" },
  );
