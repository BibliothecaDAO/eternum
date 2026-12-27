import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import { useOpeningStore } from "../opening/opening-store";
import { useSeenOnceLeft } from "./new-steps";
import { achievementLine } from "@realms-world/identity";

const LINES = [achievementLine("FIGHTER", 1), achievementLine("BUILDER", 2)];
const seen = () => LINES.filter((line) => useOpeningStore.getState().seen.has(line));

const Page = ({ name, line }: { name: string; line: string }) => {
  useSeenOnceLeft(name, [line]);
  return null;
};

it("marks a page's new steps seen when it is left, not when React mounts it twice as in development", async () => {
  const root = createRoot(document.createElement("div"));
  const show = (name: string, line: string) =>
    act(async () =>
      root.render(
        <StrictMode>
          <Page name={name} line={line} />
        </StrictMode>,
      ),
    );
  await show("surface", LINES[0]!);
  expect(seen()).toEqual([]);
  await show("realm", LINES[1]!);
  expect(seen()).toEqual([LINES[0]]);
  await act(async () => root.unmount());
  expect(seen()).toEqual(LINES);
});
