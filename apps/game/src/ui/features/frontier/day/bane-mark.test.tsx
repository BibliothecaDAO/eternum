import { dayMark } from "@/three/ui/ui-kit";
import { sharedWords } from "@bibliothecadao/types";
import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { useNamedTips } from "@/ui/design-system/kit/named-tips";
import { words } from "@/ui/design-system/kit/words";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BuildingCardView } from "../building/building-card";
import { ArmyCard } from "../hud/army-row";
import { drawPart } from "@/testing/drawn-part";
import { DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { hudLook } from "@/three/ui/hud-look";
import { armyPanel } from "../army/army-screen";
import { fightForecast } from "../sites/site-card-screen";
import { SiteCardView } from "../sites/site-card-view";
import type { BoonKind, BoonToday } from "./boon-face";
import { BaneDayProvider, BaneFigure as CutFigure } from "./bane-mark";

const day = vi.hoisted(() => ({ today: [] as readonly BoonToday[] }));
vi.mock("./boon-face", async (original) => ({
  ...(await original<typeof import("./boon-face")>()),
  useBoonsToday: () => day.today,
}));

let root: Root | undefined;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  day.today = [];
  useTooltipStore.getState().setTooltip(null);
});

const lineOf = (kind: BoonKind, effect: "boon" | "bane", percent: number) =>
  words.dayBanner.boonLine(sharedWords.boons[kind][effect], words.dayBanner.boonFigures[kind], percent, "02:13");

const onItsDay = "";
const LINES: Record<BoonKind, { mark: "▾" | "▲"; line: string }> = {
  Worker: { mark: "▾", line: lineOf("Worker", "bane", 75) },
  Traveller: { mark: "▾", line: lineOf("Traveller", "bane", 75) },
  Warrior: { mark: "▲", line: lineOf("Warrior", "bane", 115) },
  Hunter: { mark: "▾", line: lineOf("Hunter", "bane", 75) },
};

const onBaneDay = (kind: BoonKind | null) => {
  day.today = kind
    ? [
        {
          effect: "bane",
          kind,
          ...LINES[kind],
          onItsDay,
          iconUrl: dayMark(kind, "bane"),
          name: sharedWords.boons[kind].bane,
        },
      ]
    : [];
};

const NamedTips = () => {
  useNamedTips();
  return null;
};

const draw = (node: ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <BaneDayProvider realm={null}>
        <NamedTips />
        {node}
      </BaneDayProvider>,
    ),
  );
};

const everyFigure = (
  <>
    <DrawnSheet />
    <BuildingCardView
      name="Farm"
      icon="farm"
      standing={1}
      makes={{ iconUrl: dayMark("Worker", "boon"), rate: "+5/min" }}
      node={undefined}
      onClose={() => undefined}
    />
    <ArmyCard
      label="Knights"
      number={1}
      art="troops"
      stamina={{ current: 42, max: 180, perExplore: 20 }}
      selected={false}
    />
  </>
);

const marked = (figure: BoonKind, within: HTMLElement = host) =>
  [...within.querySelectorAll<HTMLElement>(`[data-bane-figure="${figure}"]`)].map(
    (each) => `${seenText(each)}${each.dataset.baneSign ?? ""}`,
  );

const hover = (element: Element) => {
  const over = new MouseEvent("pointerover", { bubbles: true });
  Object.defineProperty(over, "pointerType", { value: "mouse" });
  act(() => element.dispatchEvent(over));
  const tip = document.createElement("div");
  const tipRoot = createRoot(tip);
  act(() => tipRoot.render(<>{useTooltipStore.getState().tooltip?.content}</>));
  const lines = [...tip.querySelectorAll(".ui-tip__line")].map((line) => line.textContent);
  act(() => tipRoot.unmount());
  return lines;
};

describe("a bane day on the figures it cuts", () => {
  it("marks each production figure crimson with ▾ under the Worker's Bane, and no other figure", () => {
    onBaneDay("Worker");
    draw(everyFigure);
    expect(marked("Worker")).toEqual(["+5/min▾"]);
    expect(marked("Traveller")).toEqual([]);
    expect(marked("Warrior")).toEqual([]);
    expect(host.querySelector('[data-bane-line="Worker"]')?.textContent).toBe(LINES.Worker.line);
  });

  it("marks the stamina figures under the Traveller's Bane: the row, the panel's bar and its Full in, with the line in the panel", () => {
    onBaneDay("Traveller");
    draw(everyFigure);
    expect(marked("Traveller")).toEqual(["42/180▾"]);
    expect(marked("Worker")).toEqual([]);
    const look = hudLook("frontier", true);
    const { surface, clear } = drawPart(
      look,
      armyPanel(
        {
          label: "Knights",
          side: "own",
          army: {
            art: "troops",
            troops: 50,
            stamina: { current: 42, max: 180, perExplore: 20 },
            secondsToFull: 24_000,
          },
          bane: day.today[0],
          oaths: null,
          foot: () => [],
          close: () => {},
        },
        { look, width: 380, height: 700 },
      ),
    );
    expect(marked("Traveller", surface)).toEqual(["42/180▾", "Full in 6h 40m▾"]);
    expect(surface.querySelector('[data-bane-line="Traveller"]')?.textContent).toBe(LINES.Traveller.line);
    clear();
  });

  it("marks a full bar's figure nowhere, since the bane slows only what is still filling", () => {
    onBaneDay("Traveller");
    draw(
      <ArmyCard
        label="Knights"
        number={1}
        art="troops"
        stamina={{ current: 180, max: 180, perExplore: 20 }}
        selected={false}
      />,
    );
    expect(marked("Traveller")).toEqual([]);
  });

  it("marks nothing on a calm day or a bane that cuts no HUD figure", () => {
    for (const figure of [null, "Hunter"] as const) {
      onBaneDay(figure);
      draw(everyFigure);
      expect(host.querySelectorAll("[data-bane-figure], [data-bane-line]")).toHaveLength(0);
      act(() => root?.unmount());
      host.remove();
    }
    root = undefined;
  });

  it("marks no figure crimson when the day's effect is a Boon", () => {
    day.today = [
      {
        effect: "boon",
        kind: "Worker",
        iconUrl: dayMark("Worker", "boon"),
        name: sharedWords.boons.Worker.boon,
        line: lineOf("Worker", "boon", 125),
        onItsDay,
        mark: "▲",
      },
    ];
    draw(everyFigure);
    expect(host.querySelectorAll("[data-bane-figure], [data-bane-line]")).toHaveLength(0);
  });

  it("says the bane's line alone on a cut figure that had no tooltip of its own", () => {
    onBaneDay("Worker");
    draw(<CutFigure figure="Worker">+5/min</CutFigure>);
    expect(hover(host.querySelector("[data-bane-figure=Worker]")!)).toEqual([LINES.Worker.line]);
  });

  it("marks a site's guards under the Warrior's Bane and names the bane under it, never an enemy army's", () => {
    onBaneDay("Warrior");
    draw(
      <>
        <DrawnSheet />
        <SiteCardView
          site="Camp"
          beast={undefined}
          army={null}
          guard={180}
          fight={undefined}
          pay={null}
          verb={null}
          onClose={() => undefined}
        />
      </>,
    );
    expect(marked("Warrior")).toEqual(["180▲"]);
    expect(host.querySelector('[data-bane-figure="Warrior"]')?.getAttribute("aria-label")).toBe(
      `180, ${LINES.Warrior.line}`,
    );
    expect(host.querySelector('[data-bane-line="Warrior"]')?.textContent).toBe(LINES.Warrior.line);
    const look = hudLook("frontier", true);
    const { surface, clear } = drawPart(
      look,
      fightForecast(
        {
          army: { art: "troops", troops: 200 },
          guard: 180,
          facing: undefined,
          beast: undefined,
          enemyCategory: undefined,
          figures: undefined,
          guardIcon: "troops",
          siteGuard: false,
          bane: day.today[0],
        },
        look,
        null,
      ),
    );
    expect(surface.querySelectorAll("[data-bane-figure], [data-bane-line]")).toHaveLength(0);
    clear();
  });
});
