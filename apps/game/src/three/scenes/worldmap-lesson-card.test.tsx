import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { OPENING_RULES } from "@/ui/features/frontier/opening/opening-fixtures";
import { useMarkMapLesson } from "@/ui/features/frontier/opening/map-lesson";
import type { TutorialDisplay } from "@/ui/features/frontier/opening/opening-state";
import { configManager } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";
import { MAP_CENTER, worldMapCamera } from "./worldmap-camera.test-support";
import { followLessonOnMap, type MapLesson } from "./worldmap-lesson-request";

afterEach(() => vi.restoreAllMocks());

const FIRST_CAMP = { col: 12, row: 14 };
const NEXT_CAMP = { col: 14, row: 14 };

const fightAt = (tile: HexPosition, status: TutorialDisplay["status"] = "showing"): TutorialDisplay => ({
  moment: "attack",
  rules: { ...OPENING_RULES, firstFight: { tile, army: 21, attacks: 1 } },
  status,
  closesAs: "attack",
});

const mapWithAnArmyPicked = () => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(MAP_CENTER);
  const { scene, openedCards } = worldMapCamera({ col: 4, row: 5 });
  const lit: (HexPosition | null)[] = [];
  const map = Object.assign(scene, {
    highlightHexManager: { setTeachHex: (hex: HexPosition | null) => lit.push(hex) },
    refreshSelectedArmyOrders: () => {},
    selectedOrderableArmyId: () => 21,
  }) as unknown as { showMapLesson: (lesson: MapLesson | null) => void };
  const stop = followLessonOnMap((lesson) => map.showMapLesson(lesson));
  const Hud = ({ line }: { line: TutorialDisplay | null }) => {
    useMarkMapLesson(line);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  const teach = (line: TutorialDisplay | null) => act(() => root.render(<Hud line={line} />));
  const leave = () => {
    act(() => root.unmount());
    stop();
  };
  return { teach, leave, openedCards, lit };
};

it("opens the first fight's camp once, and only lights the next one when the lesson moves to it", () => {
  const { teach, leave, openedCards, lit } = mapWithAnArmyPicked();
  teach(fightAt(FIRST_CAMP));
  expect(openedCards).toEqual([FIRST_CAMP]);
  const litFirst = lit.at(-1);
  teach(fightAt(NEXT_CAMP));
  expect(openedCards).toEqual([FIRST_CAMP]);
  expect(lit.at(-1)).toEqual({ col: litFirst!.col + 2, row: litFirst!.row });
  leave();
  expect(lit.at(-1)).toBeNull();
});

it("opens the camp again for a fight taught after the lesson was put away", () => {
  const { teach, leave, openedCards } = mapWithAnArmyPicked();
  teach(fightAt(FIRST_CAMP));
  teach(fightAt(FIRST_CAMP, "completed"));
  teach(fightAt(NEXT_CAMP));
  expect(openedCards).toEqual([FIRST_CAMP, NEXT_CAMP]);
  leave();
});
