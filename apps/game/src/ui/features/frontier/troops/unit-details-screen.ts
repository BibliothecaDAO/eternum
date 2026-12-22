import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { type UnitDetails, type UnitDetailsSubject, unitDetailsOf } from "./unit-details";

const CARD_WIDTH = 304;
const PORTRAIT = 44;

export const unitDetailsCard = (subject: UnitDetailsSubject, look: HudLook): UiBox => {
  const { chip, plate, portrait } = kitOf(look);
  const { type, tone } = look;
  const { role, side, mark, callout, rule, rows } = unitDetailsOf(subject);
  return plate(
    column(
      [
        row(
          [
            portrait(iconUrl(subject.art, 128), false, PORTRAIT, {
              marks: { bottomRight: { iconUrl: iconUrl(mark), label: role, size: 20 } },
            }),
            column([text(subject.name, type.title, tone.ink), row([chip(role, { tint: side })])], {
              gap: 2,
              grow: 1,
            }),
          ],
          { gap: 10, align: "center" },
        ),
        plate(
          column(
            [
              row([image(iconUrl(mark), 16), text(callout, type.strong, tone.ink, { shrink: true })], {
                gap: 6,
                align: "center",
              }),
              text(rule, type.label, tone.muted),
            ],
            { gap: 2, pad: [8, 10, 8, 10] },
          ),
          { face: "well" },
        ),
        ...rows.map((each, index) => detailRow(each, index > 0, look)),
      ],
      {
        width: CARD_WIDTH,
        gap: 10,
        pad: [12, 12, 12, 12],
        element: { tag: "div", label: subject.name, attributes: { role: "note", "data-unit-details-popover": "" } },
      },
    ),
  );
};

export const unitDetailsTrigger = (unit: UnitDetailsSubject, portrait: UiNode, look: HudLook): UiBox =>
  row([portrait], {
    element: {
      tag: "button",
      label: words.unitDetails.inspectLabel(unit.name),
      tip: unitDetailsCard(unit, look),
      attributes: { "data-unit-details-trigger": unit.name },
    },
  });

const VALUE_TONE = { good: "good", warn: "gold", bad: "bad" } as const;

const detailRow = ({ label, value, tone: said }: UnitDetails["rows"][number], ruled: boolean, look: HudLook): UiBox => {
  const { type, tone } = look;
  return column(
    [
      ruled && kitOf(look).rule(),
      row(
        [
          text(label, type.label, tone.muted),
          text(value, type.labelStrong, said ? tone[VALUE_TONE[said]] : tone.ink, { align: "end", grow: 1 }),
        ],
        { gap: 12 },
      ),
    ],
    { gap: 6 },
  );
};
