import type { PrizePoolStanding } from "@bibliothecadao/types";

import { listRow, TONE, TYPE } from "@/three/ui/ui-kit";
import type { UiPageSize } from "@/three/ui/parts/page";
import { APP_LOOK } from "@/three/ui/ui-look";
import { text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { prizesInside } from "@/ui/features/frontier/achievements/prizes-screen";

import { type SmallWindow, smallWindow, windowWithin } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { playersOf, racePartsOf } from "./race-parts";
import { resultWindow } from "./season-result";
import type { PastSeasonRow, ResultState, SeasonRace } from "./season-screen";

const BOARD = { width: 560, phoneMargin: 16, heightMargin: 32 } as const;
const BOARD_HEIGHT = { most: 720, aroundOnPhone: 190, around: 200 } as const;
const AROUND_THE_ROWS = 190;
const HEAD = 80;
const boardHeight = ({ height, phone }: UiPageSize): number =>
  phone ? height - BOARD_HEIGHT.aroundOnPhone : Math.min(BOARD_HEIGHT.most, height - BOARD_HEIGHT.around);

const { aspectHead, aspectIcon, aspectTone, boardInside, rankMark } = racePartsOf(APP_LOOK);

const boardWindow = (race: SeasonRace, chooseBoard: (board: SeasonRace["board"]) => void, close: () => void) => {
  const shown = race.cards.find(({ aspectId }) => aspectId === race.board);
  return {
    close,
    dialog: (size) => {
      const { width, height, phone } = size;
      return windowWithin(
        {
          title: words.season.gloryLeaderboard,
          line: shown ? undefined : playersOf(race),
          close,
          attributes: { "data-roster": String(race.board) },
          body: (inside) =>
            boardInside(
              race,
              { chooseBoard },
              {
                phone,
                width: inside,
                head: shown && aspectHead(shown),
                height: boardHeight(size) - AROUND_THE_ROWS - (shown ? HEAD : 0),
              },
            ),
        },
        {
          width: phone ? width - BOARD.phoneMargin : Math.min(BOARD.width, width - BOARD.phoneMargin),
          maxHeight: height - BOARD.heightMargin,
        },
      );
    },
  } satisfies SmallWindow;
};

const pastSeasonRows = (past: readonly PastSeasonRow[]): UiBox[] =>
  past.map(({ key, title, detail, picture, winner, open }) =>
    listRow({
      key,
      pictureUrl: picture,
      title,
      detail,
      press: open,
      end: winner
        ? [
            winner.medal && rankMark(1, { size: 20 }),
            !winner.medal && winner.aspect !== null && aspectIcon(winner.aspect, 20),
            text(winner.name, TYPE.strong, winner.aspect === null ? TONE.muted : aspectTone(winner.aspect)),
          ]
        : undefined,
    }),
  );

interface BoardWindowProps {
  race: SeasonRace;
  chooseBoard: (board: SeasonRace["board"]) => void;
  close: () => void;
}

export const BoardWindow = ({ race, chooseBoard, close }: BoardWindowProps) => {
  useSmallWindow(boardWindow(race, chooseBoard, close));
  return null;
};

export const PastSeasonsWindow = ({ past, close }: { past: readonly PastSeasonRow[]; close: () => void }) => {
  useSmallWindow(
    smallWindow({
      title: words.season.pastSeasons,
      close,
      attributes: { "data-past-seasons": "" },
      body: () => pastSeasonRows(past),
    }),
  );
  return null;
};

export const PrizesWindow = ({ pools, close }: { pools: readonly PrizePoolStanding[]; close: () => void }) => {
  useSmallWindow(
    smallWindow({ title: words.prizes.title, close, body: (width) => [prizesInside(pools, APP_LOOK, width)] }),
  );
  return null;
};

export const ResultWindow = ({ result, close }: { result: ResultState; close: () => void }) => {
  useSmallWindow(resultWindow(result, close));
  return null;
};
