import { orders } from "@bibliothecadao/types";

import { orderSign } from "@/three/constants/kit-pictures";
import { column } from "@/three/ui/ui-node";
import { orderMeaning } from "@/ui/design-system/icon-meaning";

import type { PartSamples } from "./gallery";

const LINE = "Over a scene";
const press = () => {};

export const bigButtonSamples: PartSamples = ({ kit, phone }) => [
  kit.bigButton({ word: "Begin", press }, { phone }),
  kit.bigButton({ word: "Begin", note: "What it opens", press }, { phone }),
  kit.bigButton({ word: "Begin", press: null }, { phone }),
  kit.bigButton({ word: "Begin", press, signUrl: orderSign(orderMeaning(orders[0]!.orderId)) }, { phone }),
];

export const shadeSamples: PartSamples = ({ kit, width }) => [
  column([kit.shade(width, 60, "top", 0.7)], { width, height: 60, scroll: {} }),
  column([kit.shade(width, 60, "foot", 0.7)], { width, height: 60, scroll: {} }),
];

export const bigTitleSamples: PartSamples = ({ kit, width }) => [
  kit.bigTitle(LINE, { phone: true, tint: "gold" }),
  kit.bigTitle(LINE, { phone: true, tint: "lilac" }),
  ...[360, 1440].map((barWidth) => kit.bigTitle(LINE, { barWidth })),
  ...[150, 900, 1_350].map((passed) =>
    column(
      [
        kit.bigTitle(LINE, {
          bursts: true,
          pageWidth: width,
          notes: [kit.chip("-180", { tint: "bad" })],
          lastsMs: 1_500,
          passedMs: () => passed,
          isStill: () => false,
        }),
      ],
      { width, height: 240, pad: [100, 0, 0, 0], align: "center" },
    ),
  ),
];
