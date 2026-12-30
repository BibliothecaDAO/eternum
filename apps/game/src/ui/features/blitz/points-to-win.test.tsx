import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const countPoints = vi.fn();
const waitForAction = vi.fn();
vi.mock("@/sync/active-game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({ actions: { countPoints }, waitForAction }),
}));

import { useCountPointsEachSecondWhile } from "./points-to-win";

const Counter = ({ reached, second }: { reached: boolean; second: number }) => {
  useCountPointsEachSecondWhile({ reached, second });
  return null;
};

let root: Root;
const at = async (second: number, reached: boolean) => {
  await act(async () => root.render(<Counter reached={reached} second={second} />));
};

beforeEach(() => {
  countPoints.mockResolvedValue({ transaction_hash: "0x1" });
  waitForAction.mockResolvedValue({ hash: "0x1", block: 9, status: "SUCCEEDED" });
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  countPoints.mockReset();
  waitForAction.mockReset();
});

it("counts each second the points to win stay reached, so a count that lands a second short is followed", async () => {
  await at(999, false);
  expect(countPoints).not.toHaveBeenCalled();
  await at(1_000, true);
  expect(countPoints).toHaveBeenCalledTimes(1);
  await at(1_001, true);
  expect(countPoints).toHaveBeenCalledTimes(2);
  await at(1_002, false);
  expect(countPoints).toHaveBeenCalledTimes(2);
});

it("counts again the next second when a count could not be sent", async () => {
  countPoints.mockRejectedValueOnce(new Error("no connection"));
  await at(1_000, true);
  await at(1_001, true);
  expect(countPoints).toHaveBeenCalledTimes(2);
});
