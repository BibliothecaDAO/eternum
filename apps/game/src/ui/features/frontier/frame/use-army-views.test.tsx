import { letFallenGo, tellFallen } from "@/three/combat/fallen-fighters";
import { holdFightFigures } from "@/three/combat/fight-hold";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import type { DockArmy } from "../hud/dock-armies";
import { useArmiesBeforeBlow } from "./use-army-views";

const [KNIGHT, PALADIN, CAMP] = [201, 211, 710];
const army = (explorerId: number, number: number, troops: number) => ({ explorerId, number, troops }) as DockArmy;

it("keeps an army in its place in the dock, with the troops it had, then 0 while the map shows it fall", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const Dock = ({ armies }: { armies: DockArmy[] }) =>
    useArmiesBeforeBlow(armies)
      .map(({ number, troops }) => `${number}: ${troops}`)
      .join(", ");
  const paladin = army(PALADIN, 2, 1_700);
  act(() => root.render(<Dock armies={[army(KNIGHT, 1, 250), paladin]} />));

  let fightIsOver = () => {};
  act(() => {
    fightIsOver = holdFightFigures([KNIGHT, CAMP]).letGo;
  });
  act(() => root.render(<Dock armies={[paladin]} />));
  expect(host.textContent).toBe("1: 250, 2: 1700");

  act(() => {
    tellFallen(KNIGHT);
    fightIsOver();
  });
  expect(host.textContent).toBe("1: 0, 2: 1700");

  act(() => void letFallenGo(KNIGHT));
  expect(host.textContent).toBe("2: 1700");
  act(() => root.unmount());
});
