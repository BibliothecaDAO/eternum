import { act } from "react";
import { createRoot } from "react-dom/client";
import { formatGain, formatShortChange } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { words } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { MapSiteCardView } from "./map-site-card";

const army = (current: number): DockArmy =>
  ({
    explorerId: 201,
    number: 1,
    label: "1,498 Knights",
    art: "knight-t1",
    stamina: { current, max: 180, perExplore: 20 },
    secondsToFull: undefined,
    troops: 1498,
    ethereal: undefined,
  }) as DockArmy;

const wellCard = (current: number, gain: number) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <>
        <DrawnSheet />
        <MapSiteCardView
          kind="Well"
          gain={gain}
          army={army(current)}
          taker={undefined}
          action={null}
          onClose={() => {}}
        />
      </>,
    ),
  );
  const user = host.querySelector("[data-site-user]")!;
  const meter = user.querySelector('[role="meter"]')!;
  const read = {
    held: Number(meter.getAttribute("aria-valuenow")),
    change: user.querySelector("[data-stamina-change]")!.textContent,
    rule: host.querySelector("[data-site-rule]")!.textContent,
  };
  act(() => root.unmount());
  host.remove();
  return read;
};

it("shows the army's stamina as it is, what the Well adds and what it comes to", () => {
  expect(wellCard(102, 72)).toEqual({
    held: 102,
    change: formatShortChange(102, 174),
    rule: words.siteUse.wellRule(formatGain(72)),
  });
});

it("adds only the refill that fits under the bar's maximum", () => {
  expect(wellCard(150, 72)).toEqual({
    held: 150,
    change: formatShortChange(150, 180),
    rule: words.siteUse.wellRule(formatGain(30)),
  });
  expect(wellCard(180, 72)).toEqual({
    held: 180,
    change: formatShortChange(180, 180),
    rule: words.siteUse.wellFull,
  });
});
