import { BLITZ_SEATS } from "@bibliothecadao/eternum";
import { TROOP_TYPES } from "@bibliothecadao/types";
import { useMemo } from "react";

import type { BlitzQueue } from "@/shell/blitz-queue/blitz-queue";
import { button, plate, read, TONE, TYPE } from "@/three/ui/ui-kit";
import { image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { type SmallWindow, smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

const SEAT = 44;
const queueWords = words.blitzQueue;

const seat = (index: number, taken: boolean): UiBox => {
  const troop = troopMeaning({ category: TROOP_TYPES[index % TROOP_TYPES.length]!, tier: "T1" });
  return plate(
    stack([taken ? image(iconUrl(troop), SEAT - 8) : text("?", TYPE.strong, TONE.muted)], {
      width: SEAT,
      height: SEAT,
      align: "center",
      justify: "center",
    }),
    { face: "well" },
  );
};

const seats = (taken: number): UiBox =>
  row(
    Array.from({ length: BLITZ_SEATS }, (_, index) => seat(index, index < taken)),
    {
      gap: 8,
      justify: "center",
      element: { tag: "div", label: queueWords.finding(taken, BLITZ_SEATS), attributes: { role: "status" } },
    },
  );

export const queueWindow = ({ place, match }: BlitzQueue, leave: () => void): SmallWindow | null => {
  if (match)
    return smallWindow({
      title: queueWords.matchFound,
      close: () => {},
      body: () => [seats(BLITZ_SEATS), read(queueWords.startsWhenAllIn)],
    });
  if (place?.noMatch)
    return smallWindow({
      title: queueWords.noMatch,
      close: leave,
      body: () => [read(queueWords.noMatchLine(BLITZ_SEATS))],
      actions: [button(queueWords.close, leave)],
    });
  return (
    place &&
    smallWindow({
      title: queueWords.finding(place.found, BLITZ_SEATS),
      close: leave,
      body: () => [seats(place.found)],
      actions: [button(queueWords.leave, leave)],
    })
  );
};

const Shown = ({ window }: { window: SmallWindow }) => {
  useSmallWindow(window);
  return null;
};

export const BlitzQueueWindow = ({ queue, leave }: { queue: BlitzQueue; leave: () => void }) => {
  const window = useMemo(() => queueWindow(queue, leave), [queue, leave]);
  return window && <Shown window={window} />;
};
