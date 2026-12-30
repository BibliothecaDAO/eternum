import { configManager } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { onGameSecond } from "@/testing/chain-clock";
import { InGame } from "@/testing/in-game";

import { useGameFinished } from "./game-clock";

const ENDS_AT = 2_000;

afterEach(() => {
  vi.restoreAllMocks();
});

it("draws again when the game finishes, and at no second before or after", () => {
  vi.spyOn(configManager, "getTick").mockReturnValue(1);
  let isOver = false;
  vi.spyOn(configManager, "isGameOver").mockImplementation(() => isOver);
  vi.spyOn(configManager, "getDevModeConfig").mockReturnValue({ dev_mode_on: false } as never);
  vi.spyOn(configManager, "getSeasonConfig").mockReturnValue({ startMainAt: 1_000, endAt: ENDS_AT } as never);
  onGameSecond(ENDS_AT - 30);
  const drawn: boolean[] = [];
  const Finished = () => {
    drawn.push(useGameFinished());
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <InGame store={new NativeFactStore()}>
        <Finished />
      </InGame>,
    ),
  );
  for (let second = ENDS_AT - 29; second <= ENDS_AT + 30; second += 1) {
    isOver = second >= ENDS_AT;
    act(() => onGameSecond(second));
  }
  act(() => root.unmount());
  expect(drawn).toEqual([false, true]);
});
