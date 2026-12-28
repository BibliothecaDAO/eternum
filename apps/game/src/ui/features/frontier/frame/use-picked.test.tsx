import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { holdFightFigures, letGoOfAllFights } from "@/three/combat/fight-hold";
import { type FoeBlock, useFoeBlockStore } from "@/three/map-plates/foe-block";

import { showVictoryBurst, victoryBurstDue } from "../sites/victory-burst";
import type { SiteClear } from "../sites/site-outcome";
import { type HudForm, seated } from "./hud-seats";
import { usePicked } from "./use-picked";

const ARMY = 7;
const CAMP = 9;
const clear = { siteId: CAMP } as SiteClear;

let host: HTMLDivElement;
let root: Root;

const Lesson = ({ form }: { form: HudForm }) => {
  const picked = usePicked(form === "desktop" ? [{ explorerId: ARMY }] : []);
  const seats = seated(form, { stands: (group) => group === "lesson", picked, coveredByWeb: false });
  return <span>{seats.length > 0 ? "shown" : "away"}</span>;
};

const standFoe = (block: FoeBlock | null) => act(() => useFoeBlockStore.getState().stand(block));

beforeEach(() => {
  host = document.createElement("div");
  root = createRoot(host);
  useUIStore.setState((state) => ({ entityActions: { ...state.entityActions, selectedEntityId: ARMY } }));
});
afterEach(() => {
  act(() => {
    root.unmount();
    letGoOfAllFights();
  });
  useFoeBlockStore.getState().stand(null);
});

it.each<HudForm>(["phone", "desktop"])(
  "the lesson is back the moment a fight is over, its army still picked: %s",
  (form) => {
    act(() => root.render(<Lesson form={form} />));
    expect(host.textContent).toBe("shown");

    standFoe({ ownId: ARMY, foeId: CAMP } as FoeBlock);
    expect(host.textContent).toBe("away");

    const fight = holdFightFigures([ARMY, CAMP]);
    standFoe(null);
    expect(host.textContent).toBe("away");

    act(() => fight.letGo());
    expect(host.textContent).toBe("shown");
  },
);

it("the lesson stays away from the last blow until Victory has played", () => {
  act(() => root.render(<Lesson form="phone" />));
  const fight = holdFightFigures([ARMY, CAMP]);
  act(() => {
    victoryBurstDue(clear);
    fight.letGo();
  });
  expect(host.textContent).toBe("away");
  act(() => showVictoryBurst(clear, { x: 0, y: 0 }, []));
  expect(host.textContent).toBe("away");
});
