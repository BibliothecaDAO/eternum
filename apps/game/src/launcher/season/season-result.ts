import { aspectName } from "@bibliothecadao/types";

import { button, figure, icon, loadingRows, TONE, TYPE } from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { type SmallWindow, smallWindow } from "../windows/small-window";
import { racePartsOf } from "./race-parts";
import type { ResultState } from "./season-screen";

type ReadResult = Extract<ResultState, { state: "read" }>;

const { aspectIcon, aspectTone, failed } = racePartsOf(APP_LOOK);
const art = (meaning: IconMeaning): string => iconUrl(meaning, 128);

const realmHead = ({ name: realm, aspect, order }: Pick<ReadResult, "name" | "aspect" | "order">) =>
  row(
    [
      aspect !== null && aspectIcon(aspect, 46),
      column(
        [
          text(realm, TYPE.heading, TONE.ink, { lines: 1 }),
          row(
            [
              aspect !== null && text(aspectName(aspect), TYPE.label, aspectTone(aspect)),
              order && icon(iconUrl(orderMeaning(order.orderId)), 16),
              order && text(order.orderName, TYPE.label, TONE.muted),
            ],
            { gap: 6, wrap: true, align: "center" },
          ),
        ],
        { grow: 1 },
      ),
    ],
    { gap: 12, align: "center" },
  );

const DEEDS_A_ROW = 2;

const readResult = (result: ReadResult): UiBox => {
  const { figures, deeds } = result;
  const deedRows = Array.from({ length: Math.ceil(deeds.length / DEEDS_A_ROW) }, (_, index) =>
    deeds.slice(index * DEEDS_A_ROW, (index + 1) * DEEDS_A_ROW),
  );
  return column(
    [
      realmHead(result),
      row(
        figures.map(({ value, label }) => figure({ key: label, value, caption: label, well: true, grow: 1 })),
        { gap: 8, align: "stretch" },
      ),
      ...deedRows.map((deedRow) =>
        row(
          deedRow.map(({ icon: meaning, value, label }) =>
            figure({
              key: label,
              value,
              caption: label,
              iconUrl: meaning && art(meaning),
              layout: "beside",
              align: "start",
              grow: 1,
            }),
          ),
          { gap: 8 },
        ),
      ),
    ],
    { gap: 12 },
  );
};

const resultInside = (result: ResultState): UiBox => {
  if (result.state === "loading") return loadingRows(words.homeStep.loading, 3);
  if (result.state === "failed") return failed(failureLine("results"), result.retry);
  return readResult(result);
};

export const resultWindow = (result: ResultState, close: () => void): SmallWindow =>
  smallWindow({
    title: words.recap.season,
    close,
    attributes: { "data-result": result.state },
    body: () => [resultInside(result)],
    actions:
      result.state === "read"
        ? [button(words.share.share, result.share, { kind: "primary", iconUrl: art("share") })]
        : undefined,
  });
