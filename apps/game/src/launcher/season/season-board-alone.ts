import type { PlaceScreen } from "@/three/launcher/place";
import { listRow, outlined, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
import { column, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { inTheMiddle, placeMeasures, type PlaceRoom } from "../place-frame";
import { playersOf, racePartsOf } from "./race-parts";
import type { RaceDoors } from "./season-race-screen";
import type { ResultState, SeasonRace } from "./season-screen";

const WIDEST = 560;
const STATUS_ROOM = 32;
const AROUND_THE_ROWS = 170;
const OWN_ROW = 64;
const { gloryBoard } = racePartsOf(APP_LOOK);

const winnerAndPlayers = (race: SeasonRace): UiBox => {
  const players = playersOf(race);
  return column([
    race.outcome && text(race.outcome.line, TYPE.strong, TONE.gold, { lines: 1 }),
    players !== undefined && text(players, TYPE.label, TONE.muted, { lines: 1 }),
  ]);
};

const ownRow = (result: ResultState, open: () => void): UiBox => {
  const place = result.state === "read" ? result.figures[0] : undefined;
  return panel({
    flush: true,
    body: [
      listRow({
        key: "own-result",
        title: words.recap.season,
        detail: place?.label,
        press: open,
        own: true,
        amount: place && { value: place.value, column: [place.value] },
      }),
    ],
  });
};

export const boardAlone = (race: SeasonRace, doors: RaceDoors, screen: PlaceScreen, room: PlaceRoom): UiChildren => {
  const { side } = placeMeasures(screen.phone);
  const width = Math.min(WIDEST, screen.width - side * 2);
  const top = room.top + STATUS_ROOM;
  const forRows =
    room.foot - top - AROUND_THE_ROWS - (race.outcome ? TYPE.strong.line : 0) - (race.result ? OWN_ROW : 0);
  const board = gloryBoard(
    race,
    { chooseBoard: doors.openBoard },
    { phone: screen.phone, width, height: forRows, head: winnerAndPlayers(race) },
  );
  return [
    column([text(race.status, outlined(TYPE.strong), TONE.ink, { lines: 1 })], {
      offset: [side, room.top],
      element: { tag: "div", attributes: { "data-season-race": "" } },
    }),
    inTheMiddle(column([board, race.result && ownRow(race.result, doors.openResult)], { width, gap: 8 }), screen, {
      top,
      foot: room.foot,
    }),
  ];
};
