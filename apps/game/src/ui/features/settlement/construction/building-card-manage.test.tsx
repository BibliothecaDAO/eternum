// @vitest-environment jsdom
import { BuildingType, ResourcesIds } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const layout = vi.hoisted(() => ({ lane: null as "portrait" | null }));
vi.mock("@/hooks/helpers/use-compact-hud", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCompactLane: () => layout.lane,
}));

import { BuildingCard } from "./select-preview-building";
import { CONSTRUCTION_WORDS } from "@/ui/design-system/kit/words";

afterEach(() => {
  document.body.innerHTML = "";
});

/** The controls a Build card offers for its type, by their names, on the desktop card or the phone's. */
const controlsOf = (count: number, lane: "portrait" | null) => {
  layout.lane = lane;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <BuildingCard
        buildingId={BuildingType.ResourceWheat}
        buildingName="Farm"
        resource={ResourcesIds.Wheat}
        onClick={() => {}}
        active={false}
        useSimpleCost={false}
        requirements={[]}
        count={count}
        onBuild={() => {}}
        onPauseResumeAll={() => {}}
        onDestroy={() => {}}
      />,
    ),
  );
  const names = [...host.querySelectorAll("button")].map(
    (button) => button.getAttribute("aria-label") ?? button.textContent?.trim(),
  );
  act(() => root.unmount());
  return names;
};

it("offers pausing and destroying a building type only once one is built, on the desktop card and the phone's", () => {
  for (const [layout, destroy] of [
    [null, CONSTRUCTION_WORDS.destroyBuilding],
    ["portrait", CONSTRUCTION_WORDS.destroyOne],
  ] as const) {
    expect(controlsOf(0, layout), destroy).not.toEqual(expect.arrayContaining([CONSTRUCTION_WORDS.pauseAll]));
    expect(controlsOf(0, layout), destroy).not.toEqual(expect.arrayContaining([destroy]));
    expect(controlsOf(1, layout), destroy).toEqual(expect.arrayContaining([CONSTRUCTION_WORDS.pauseAll, destroy]));
  }
});
