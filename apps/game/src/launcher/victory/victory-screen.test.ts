import { aspects } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";

import { victoryScreen } from "./victory-screen";

const longestAspect = aspects.map(({ name }) => name).reduce((one, other) => (other.length > one.length ? other : one));
const FIGURES = [
  { value: "18th", caption: `of 264 in ${longestAspect}` },
  { value: "4,580", caption: "Glory" },
  { value: "5,228", caption: "LORDS" },
];

let view: UiView;
let surface: HTMLElement;
beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});
afterEach(() => {
  view.dispose();
  surface.remove();
});

it.each([360, 390, 1440])("shows a season's three figures whole at %s wide", (width) => {
  const height = 740;
  Object.assign(surface.style, { width: `${width}px`, height: `${height}px` });
  view.show(() =>
    victoryScreen(
      {
        title: "Victory",
        line: null,
        figures: FIGURES,
        failure: null,
        playAgain: vi.fn(),
        home: vi.fn(),
        results: vi.fn(),
        share: null,
      },
      { width, height, phone: width < 1024 },
    ),
  );
  for (const { value, caption } of nonEmpty(FIGURES)) {
    expect(surface.textContent).toContain(value);
    expect(surface.textContent).toContain(caption);
  }
  expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
});
