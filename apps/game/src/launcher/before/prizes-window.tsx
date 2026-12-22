import { useState } from "react";

import { PREREGISTRATION, prizeArt, prizeText } from "@/shell/play/preregistration-prizes";
import { PREREGISTRATION_RULES, type RuleParts } from "@/shell/play/preregistration-rules";
import { button, read, rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { type SmallWindow, smallWindow } from "../windows/small-window";
import { paragraph } from "../windows/window-kit";
import { useSmallWindow } from "../windows/window-slot";

type PrizeLevel = (typeof PREREGISTRATION.levels)[number];

const PRIZE = 48;
const PLAYERS = 100;

const prizeRow =
  (players: number) =>
  (prize: PrizeLevel["prizes"][number]): UiBox => {
    const isGrand = prize.kind === "realms-nft";
    const said = column(
      [
        text(prizeText(prize), isGrand ? TYPE.strong : TYPE.body, TONE.ink),
        isGrand && text(words.preseason.opensAt(players), TYPE.label, TONE.gold),
      ],
      { shrink: true },
    );
    return row([image(prizeArt(prize), PRIZE), said], { key: prize.kind, gap: 8, align: "center" });
  };

const levelRow = ({ players, prizes }: PrizeLevel): UiBox =>
  row(
    [
      column([text(words.preseason.level(players), TYPE.strong, TONE.gold, { lines: 1 })], {
        width: PLAYERS,
        height: PRIZE,
        justify: "center",
      }),
      column(prizes.map(prizeRow(players)), { gap: 6, grow: 1, shrink: true }),
    ],
    { key: `level-${players}`, gap: 8, element: { tag: "li" } },
  );

const prizesWindow = (close: () => void, openRules: () => void): SmallWindow =>
  smallWindow({
    title: words.preseason.prizes,
    close,
    gap: 8,
    body: () => [
      text(words.preseason.ticket, TYPE.strong, TONE.ink),
      ...PREREGISTRATION.levels.flatMap((level) => [rule(), levelRow(level)]),
      rule(),
      read(words.preseason.levelsLine),
    ],
    actions: [button(words.preseason.rules, openRules, { iconUrl: iconUrl("book") })],
  });

const linked = (parts: RuleParts) => paragraph({ parts });

const rulesWindow = (close: () => void): SmallWindow =>
  smallWindow({
    title: words.preseason.rulesTitle(PREREGISTRATION.season),
    close,
    gap: 16,
    body: () =>
      PREREGISTRATION_RULES.map(({ title, line, list = [] }, index) =>
        column(
          [
            text(`${index + 1}. ${title}`, TYPE.strong, TONE.gold, { element: { tag: "h2" } }),
            linked(line),
            ...list.map(linked),
          ],
          { key: title, gap: 4 },
        ),
      ),
  });

export const PrizesWindow = ({ onClose }: { onClose: () => void }) => {
  const [readingRules, setReadingRules] = useState(false);
  useSmallWindow(
    readingRules ? rulesWindow(() => setReadingRules(false)) : prizesWindow(onClose, () => setReadingRules(true)),
  );
  return null;
};
