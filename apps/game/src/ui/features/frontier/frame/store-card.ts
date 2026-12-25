import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatAmount, formatDuration, formatPercent, formatRate } from "@bibliothecadao/types";

import { nearFullShare } from "../realm-stores";
import { FRONTIER_STORES, type MadeStore, type SpentAt } from "../stores";
import type { Tone } from "@/ui/design-system/kit/tone";
import { type BaneCut, cutFigure, cutLine } from "./bane-cut";
import { art, toneColor } from "./frame-marks";

export interface StoreMaker {
  line: string;
  castle?: boolean;
}

export interface StoreLine {
  kind: MadeStore;
  perHour: number | undefined;
  castleOnly?: boolean;
  level?: number;
  held: number | undefined;
  limit: number | undefined;
  filled?: number;
  tone: Tone;
  fullIn: number | undefined;
  noBuilding: boolean;
  makers?: readonly StoreMaker[];
}

export interface StoreCardView {
  line: StoreLine;
  spend: (at: SpentAt) => void;
  build: () => void;
  cut?: BaneCut;
}

export const storeCard = (look: HudLook, { line, spend, build, cut }: StoreCardView, width: number): UiBox => {
  const { type, tone } = look;
  const { icon, word } = FRONTIER_STORES[line.kind];
  const filled = line.filled ?? line.held;
  const full = line.limit !== undefined && filled !== undefined && filled >= line.limit;
  const rateCut = full || line.castleOnly ? undefined : cut;
  const rate = full ? 0 : line.perHour === undefined ? undefined : line.perHour / 3600;
  return column(
    [
      kitOf(look).rule(),
      row(
        [
          art(icon, 28),
          column(
            [
              row(
                [text(word, type.label, tone.muted), row([], { grow: 1 }), ...storeAsk(look, line, full, spend, build)],
                {
                  gap: 8,
                  align: "center",
                },
              ),
              row(
                [
                  rateCut
                    ? cutFigure(look, formatRate(rate), type.body, rateCut)
                    : text(formatRate(rate), type.body, full ? tone.warn : tone.ink),
                  line.level !== undefined &&
                    line.level > 0 &&
                    text(words.researchTree.level(line.level), type.label, tone.muted),
                ],
                { gap: 8, align: "center" },
              ),
            ],
            { gap: 2, grow: 1 },
          ),
        ],
        { gap: 8, align: "center" },
      ),
      ...(line.makers ?? []).map((maker) =>
        cut && !maker.castle
          ? cutFigure(look, maker.line, type.label, cut)
          : text(maker.line, type.label, tone.muted, { lines: 1 }),
      ),
      rateCut && cutLine(look, rateCut),
      line.limit !== undefined && storeMeter(look, { ...line, limit: line.limit }, filled, word, width),
    ],
    {
      width,
      gap: 6,
      element: { tag: "section", label: word, showWhen: line.kind, attributes: { "data-store-card": line.kind } },
    },
  );
};

const FIGURE_WIDTH = 110;

const storeMeter = (
  look: HudLook,
  line: StoreLine & { limit: number },
  filled: number | undefined,
  label: string,
  width: number,
): UiBox => {
  const held = formatAmount(line.held);
  return row(
    [
      kitOf(look).bar({
        width: width - FIGURE_WIDTH,
        value: filled ?? null,
        max: line.limit,
        tint: toneColor(look, line.tone),
        label,
      }),
      text(line.held === line.limit ? held : `${held} / ${formatAmount(line.limit)}`, look.type.label, look.tone.ink),
    ],
    { gap: 8, align: "center" },
  );
};

const storeAsk = (
  look: HudLook,
  line: StoreLine,
  full: boolean,
  spend: StoreCardView["spend"],
  build: () => void,
): UiNode[] => {
  const { chip, button } = kitOf(look);
  if (full) {
    const { spentAt } = FRONTIER_STORES[line.kind].made;
    const atRealm = spentAt === "realm";
    return [
      chip(words.full, { tint: "warn" }),
      button(atRealm ? words.realm : words.deployWord, () => spend(spentAt), {
        size: "small",
        iconUrl: atRealm ? iconUrl("realm") : undefined,
      }),
    ];
  }
  if (line.noBuilding) return [button(words.build, build, { size: "small" })];
  if (line.fullIn === undefined) return [];
  const share = line.tone === "amber" ? nearFullShare(line.filled ?? line.held, line.limit) : undefined;
  const left = `${words.fullIn} ${formatDuration(line.fullIn)}`;
  return [
    chip(share === undefined ? left : `${left} · ${formatPercent(share)}`, {
      tint: share === undefined ? undefined : "warn",
    }),
  ];
};
