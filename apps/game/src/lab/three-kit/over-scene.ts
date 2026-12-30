import { column } from "@/three/ui/ui-node";

import type { PartSamples } from "./gallery";

const LINE = "Over a scene";
const press = () => {};

export const bigButtonSamples: PartSamples = ({ kit, phone, width }) => [
  kit.bigButton({ word: "Begin", press }, { phone, width }),
  kit.bigButton({ word: "Begin", note: "What it opens", press }, { phone, width }),
  kit.bigButton({ word: "Begin", press: null }, { phone, width }),
];

export const shadeSamples: PartSamples = ({ kit, width }) => [
  column([kit.shade(width, 60, "top", 0.7)], { width, height: 60, scroll: {} }),
  column([kit.shade(width, 60, "foot", 0.7)], { width, height: 60, scroll: {} }),
  column([kit.shade(width, 60, "whole", () => 0.5)], { width, height: 60 }),
];

export const bigTitleSamples: PartSamples = ({ kit, iconUrl, width }) => [
  kit.bigTitle(LINE, { phone: true, tint: "gold" }),
  kit.bigTitle(LINE, { phone: true, tint: "lilac" }),
  kit.bigTitle(LINE, { over: "land", signUrl: iconUrl, under: ["What it leads by"], width, phone: true }),
  kit.bigTitle(LINE, { over: "land", under: ["How to win", "What to do first"], width, phone: false }),
  ...[150, 900, 1_350].map((passed) =>
    column(
      [
        kit.bigTitle(LINE, {
          bursts: true,
          pageWidth: width,
          notes: [kit.floating("+487", "gold", { of: "Labor" })],
          gap: 60,
          lastsMs: 1_500,
          passedMs: () => passed,
          isStill: () => false,
        }),
      ],
      { width, height: 240, pad: [100, 0, 0, 0], align: "center" },
    ),
  ),
];
