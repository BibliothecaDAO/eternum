import { aspectName } from "@bibliothecadao/types";

import { LORDS_PICTURE } from "@/three/constants/kit-pictures";
import { button, figure, loadingRows, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { wornRaceParts } from "./race-parts";
import type { ResultState } from "./season-screen";

type ReadResult = Extract<ResultState, { state: "read" }>;

const art = (meaning: IconMeaning): string => (meaning === "lords" ? LORDS_PICTURE : courtIcon(meaning, 128));

const DEEDS_A_ROW = 2;

const factionHead = ({ aspect, order, share }: ReadResult): UiBox =>
  row(
    [
      aspect !== null && wornRaceParts().aspectIcon(aspect, 34),
      column(
        [
          aspect !== null && text(aspectName(aspect), TYPE.strong, TONE.ink, { lines: 1 }),
          order && text(order.orderName, TYPE.label, TONE.muted, { lines: 1 }),
        ],
        { grow: 1 },
      ),
      button(words.share.share, share, { size: "small", iconUrl: art("share") }),
    ],
    { gap: 10, align: "center" },
  );

const readResult = (result: ReadResult): UiBox => {
  const deeds = [...result.figures, ...result.deeds];
  const deedRows = Array.from({ length: Math.ceil(deeds.length / DEEDS_A_ROW) }, (_, index) =>
    deeds.slice(index * DEEDS_A_ROW, (index + 1) * DEEDS_A_ROW),
  );
  return column(
    [
      factionHead(result),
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
    { gap: 4 },
  );
};

export const resultInside = (result: ResultState): UiBox => {
  if (result.state === "loading") return loadingRows(words.homeStep.loading, 3);
  if (result.state === "failed") return wornRaceParts().failed(failureLine("results"), result.retry);
  return readResult(result);
};
