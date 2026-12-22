import { sharedWords } from "@bibliothecadao/types";
import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { useNamedTips } from "@/ui/design-system/kit/named-tips";
import { words } from "@/ui/design-system/kit/words";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ArmyDetail } from "../army/army-panel";
import { ArmyCard } from "../hud/army-row";
import { RealmCard } from "../hud/realm-card";
import { storeLine, type StoreReading } from "../hud/status-strip";
import { StoreCard, type StoreLine } from "../production/store-card";
import { FightArena } from "../sites/fight-side";
import { FightForecast, SiteCardView } from "../sites/site-card-view";
import type { BoonKind, BoonToday } from "./boon-face";
import { BaneDayProvider } from "./bane-mark";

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

const LINES: Record<BoonKind, { mark: "▾" | "▲"; line: string }> = {
  Worker: { mark: "▾", line: lineOf("Worker", "bane", 75) },
  Traveller: { mark: "▾", line: lineOf("Traveller", "bane", 75) },
  Warrior: { mark: "▲", line: lineOf("Warrior", "bane", 115) },
  Hunter: { mark: "▾", line: lineOf("Hunter", "bane", 75) },
};

const onBaneDay = (kind: BoonKind | null) => {
  day.today = kind
    ? [{ effect: "bane", kind, ...LINES[kind], icon: "bane-ash-fall", name: sharedWords.boons[kind].bane }]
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

const wheat: StoreReading = {
  kind: "wheat",
  amount: 6_352,
  limit: 18_000,
  perHour: 300,
  fullIn: 40_000,
  tone: "calm",
  flyTarget: "wheat",
};

const wheatLine: StoreLine = {
  kind: "wheat",
  perHour: 300,
  held: 6_352,
  limit: 18_000,
  tone: "calm",
  fullIn: 40_000,
  noBuilding: false,
  makers: [{ line: "2 Farms +5/min" }],
};

const labor: StoreReading = { ...wheat, kind: "labor", perHour: 204, flyTarget: "labor" };
const laborLine: StoreLine = {
  ...wheatLine,
  kind: "labor",
  perHour: 204,
  makers: [{ line: "3 Workshops" }, { line: "Castle", castle: true }],
};

const everyFigure = (
  <>
    <RealmCard name="Num" kind="realm" level={1} stores={[wheat]} fragments={0} lords={0n} />
    <StoreCard line={wheatLine} onSpend={() => undefined} onBuild={() => undefined} />
    <ArmyCard
      label="Knights"
      number={1}
      art="troops"
      stamina={{ current: 42, max: 180, perExplore: 20 }}
      selected={false}
    />
    <ArmyDetail
      army={{ art: "troops", troops: 50, stamina: { current: 42, max: 180, perExplore: 20 }, secondsToFull: 24_000 }}
    />
    <FightArena
      ours={{ label: "Army", mark: null, before: 500, kept: 458 }}
      theirs={{ label: "Cyclops", mark: null, before: 180, kept: 0, bane: "Warrior" }}
    />
  </>
);

const marked = (figure: BoonKind) =>
  [...host.querySelectorAll(`[data-bane-figure="${figure}"]`)].map((node) => node.textContent);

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
    expect(marked("Worker")).toEqual(["+5/min▾", "+5/min▾", "2 Farms +5/min▾"]);
    expect(marked("Traveller")).toEqual([]);
    expect(marked("Warrior")).toEqual([]);
    expect(host.querySelector('[data-bane-line="Worker"]')?.textContent).toBe(LINES.Worker.line);
  });

  it("leaves the castle's own labor unmarked under the Worker's Bane, and a store the castle alone fills", () => {
    onBaneDay("Worker");
    const card = (line: StoreLine) => <StoreCard line={line} onSpend={() => undefined} onBuild={() => undefined} />;
    draw(card(laborLine));
    expect(marked("Worker")).toEqual(["+3.4/min▾", "3 Workshops▾"]);
    act(() => root?.unmount());
    host.remove();
    draw(
      <>
        <RealmCard
          name="Num"
          kind="realm"
          level={1}
          stores={[{ ...labor, castleOnly: true }]}
          fragments={0}
          lords={0n}
        />
        {card({ ...laborLine, castleOnly: true, makers: [{ line: "Castle", castle: true }] })}
      </>,
    );
    expect(host.textContent).toContain("+3.4/min");
    expect(host.querySelectorAll("[data-bane-figure], [data-bane-line]")).toHaveLength(0);
  });

  it("marks the stamina figures under the Traveller's Bane: the row, the panel's bar and its Full in, with the line in the panel", () => {
    onBaneDay("Traveller");
    draw(everyFigure);
    expect(marked("Traveller")).toEqual(["42/180▾", "42/180▾", "Full in 6h 40m▾"]);
    expect(marked("Worker")).toEqual([]);
    expect(host.querySelector('[data-bane-line="Traveller"]')?.textContent).toBe(LINES.Traveller.line);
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

  it("marks the beast's strength ▲ under the Warrior's Bane, never the army's own figures", () => {
    onBaneDay("Warrior");
    draw(everyFigure);
    expect(marked("Warrior")).toEqual(["180▲"]);
    expect(host.querySelector('[data-fight-side="ours"] [data-bane-figure]')).toBeNull();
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
        icon: "wheat",
        name: sharedWords.boons.Worker.boon,
        line: lineOf("Worker", "boon", 125),
        mark: "▲",
      },
    ];
    draw(everyFigure);
    expect(host.querySelectorAll("[data-bane-figure], [data-bane-line]")).toHaveLength(0);
  });

  it("adds the bane's line under a cut figure's own tooltip, and says it alone where the figure had none", () => {
    onBaneDay("Worker");
    draw(everyFigure);
    expect(hover(host.querySelector('[data-store="wheat"] [data-bane-figure]')!)).toEqual([
      storeLine(wheat),
      LINES.Worker.line,
    ]);
    expect(hover(host.querySelector('[data-store-card="wheat"] [data-bane-figure]')!)).toEqual([LINES.Worker.line]);
  });

  it("marks a site's guards under the Warrior's Bane and names the bane on the guard's own tooltip, never an enemy army's", () => {
    onBaneDay("Warrior");
    draw(
      <SiteCardView
        site="Camp"
        beast={undefined}
        army={null}
        guard={180}
        fight={undefined}
        pay={null}
        verb={null}
        onClose={() => undefined}
      />,
    );
    expect(marked("Warrior")).toEqual(["180▲"]);
    expect(hover(host.querySelector('[data-bane-figure="Warrior"] [role="img"]')!)).toEqual([
      `${words.troops} 180`,
      LINES.Warrior.line,
    ]);
    act(() =>
      root!.render(
        <BaneDayProvider realm={null}>
          <FightForecast
            army={{ art: "troops", troops: 200 }}
            guard={180}
            facing={undefined}
            beast={undefined}
            enemyCategory={undefined}
            figures={undefined}
            guardIcon="troops"
            siteGuard={false}
          />
        </BaneDayProvider>,
      ),
    );
    expect(host.querySelectorAll("[data-bane-figure], [data-bane-line]")).toHaveLength(0);
  });
});
