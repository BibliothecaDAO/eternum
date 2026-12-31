import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { beforeEach, expect, it } from "vitest";

import type { ToldStory } from "../../event-feed/told-stories";
import { type DayLine, dayEndScreen } from "./day-end-screen";

beforeEach(giveTestPageAnInterfaceSurface);

const PAGE = { width: 360, height: 740, headInset: 0, footInset: 0 };
const NOTHING = () => undefined;
const YOU = { name: words.you, aspect: null, mine: true };

const raised = {
  story: { id: "1", story: "ExplorerCreateStory", presentation: {} },
  own: true,
  parts: [YOU, " raised", " ", { picture: "knight-t1" }, "369 Knights"],
} as unknown as ToldStory;

const picturesOf = (node: UiNode): string[] => {
  if (node.kind === "image") return [node.url];
  return node.kind === "box" ? node.children.flatMap(picturesOf) : [];
};

const summaryOf = (lines: readonly DayLine[]) =>
  picturesOf(
    dayEndScreen(
      "summary",
      {
        endedDay: 1,
        newDay: 2,
        gains: { reveals: 31, cleared: 3, essence: 0, labor: 0, glory: 0 },
        history: "whole",
        lines,
        onRetry: NOTHING,
        onContinue: NOTHING,
        takesPress: true,
      },
      NOTHING,
      hudLook("frontier", true),
      PAGE,
    )!,
  );

it("signs an army raised with the army itself, once", () => {
  const added = summaryOf([raised]).filter((url) => !summaryOf([]).includes(url));
  expect(added).toEqual([iconUrl(troopTypeMeaning("Knight"))]);
});
