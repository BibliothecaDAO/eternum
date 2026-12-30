import { message } from "@bibliothecadao/types";
import { configManager } from "@bibliothecadao/eternum";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { onGameSecond } from "@/testing/chain-clock";

import { useActNowRefusal } from "./can-issue-orders";

const OPENS_AT = 1_000;

afterEach(() => {
  vi.restoreAllMocks();
});

it("draws an order's control again as its reason changes, and never once play has opened", () => {
  vi.spyOn(configManager, "getDevModeConfig").mockReturnValue({ dev_mode_on: false } as never);
  vi.spyOn(configManager, "getSeasonConfig").mockReturnValue({ startMainAt: OPENS_AT, startSettlingAt: 0 } as never);
  onGameSecond(OPENS_AT - 2);
  const drawn: (string | null)[] = [];
  const Control = () => {
    drawn.push(useActNowRefusal());
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Control />));
  for (let second = OPENS_AT - 1; second <= OPENS_AT + 60; second += 1) act(() => onGameSecond(second));
  act(() => root.unmount());
  expect(drawn).toEqual([
    message("notice.startsIn", { time: "0m 02s" }),
    message("notice.startsIn", { time: "0m 01s" }),
    null,
  ]);
});
