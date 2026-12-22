// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { words } from "@/ui/design-system/kit/words";
import { HUD_QUERIES } from "@/tokens";
import { formatFigure, rankName } from "@bibliothecadao/types";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { logisticsStamina } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research, nativeStructureConstants } from "@bibliothecadao/eternum/game-client";

import { EARLY_REALM, MID_REALM } from "./progression-fixture";
import { ResearchPanel } from "./research-panel";
import { CastleResearch } from "../upgrade/castle-view";
import { readResearchTree, RESEARCH_ERAS, type RealmResearchFacts, type TreeNode } from "./research-tree";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const layoutAt = (desktop: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: desktop && query === HUD_QUERIES.desktop,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

beforeEach(() => layoutAt(true));

const nodes = readResearchTree({
  ...MID_REALM,
  learned: { ...MID_REALM.learned, [research.ROW_SUPPLY_YARD]: { tier: 4 } },
});
const draw = (picked: string | null, onResearch = vi.fn(), onPick = vi.fn(), onFix = vi.fn(), onClose = vi.fn()) =>
  act(() =>
    root.render(
      <ResearchPanel
        nodes={nodes}
        picked={picked}
        onPick={onPick}
        sending={new Set()}
        fixFor={(need) => (need.kind === "store" ? { icon: "realm", word: "Upgrade the Castle", onFix } : undefined)}
        onResearch={onResearch}
        onClose={onClose}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
const button = (text: RegExp) => [...host.querySelectorAll("button")].find((each) => text.test(each.textContent ?? ""));
const outputPercent = (tier: number) => `${100 + (tier * MID_REALM.board.outputStepBps) / 100}%`;

it("draws every node of the three branches in one panel, each with its state, and picks one in place", () => {
  const onPick = vi.fn();
  draw("row-0", vi.fn(), onPick);
  const renderedStates = Object.fromEntries(
    [...host.querySelectorAll("[data-node]")].map((tile) => [
      tile.getAttribute("data-node"),
      tile.getAttribute("data-state"),
    ]),
  );
  expect(renderedStates).toEqual(Object.fromEntries(nodes.map(({ key, state }) => [key, state])));
  expect(host.querySelectorAll("[role='dialog']")).toHaveLength(0);
  act(() => host.querySelector<HTMLElement>("[data-node='row-5']")!.click());
  expect(onPick).toHaveBeenCalledWith("row-5");
});

it("closes as every panel does: its X and Escape", () => {
  const onClose = vi.fn();
  draw(null, vi.fn(), vi.fn(), vi.fn(), onClose);
  act(() => host.querySelector<HTMLButtonElement>("button[aria-label='Close']")!.click());
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("names each of the castle card's compact tiles on the tile itself, which a phone cannot hover (audit 10-27)", () => {
  const castle = nodes.filter((node) => node.branch === "castle");
  act(() => root.render(<CastleResearch nodes={castle} onOpen={vi.fn()} />));
  const tiles = [...host.querySelectorAll<HTMLButtonElement>("[data-node]")];
  expect(tiles.map((tile) => tile.textContent)).toEqual(castle.map((node) => node.name));
  expect(castle.map(({ key }) => key)).toEqual(["well", "shrine", "spire"]);
});

it("researches the Farm's next tier", () => {
  const onResearch = vi.fn();
  draw("row-0", onResearch);
  act(() => host.querySelector<HTMLButtonElement>("button[aria-label='Upgrade Farm']")!.click());
  expect(onResearch).toHaveBeenCalledWith(expect.objectContaining<Partial<TreeNode>>({ key: "row-0", row: 0 }));
});

it("holds a locked node's verb, says why, and offers the step that opens it", () => {
  const onFix = vi.fn();
  const realm: RealmResearchFacts = {
    ...MID_REALM,
    laborStore: (level) => nativeStructureConstants.LABOR_STORES[level]!,
    learned: { ...MID_REALM.learned, 5: { tier: 4 } },
  };
  const limited = readResearchTree(realm);
  act(() =>
    root.render(
      <ResearchPanel
        nodes={limited}
        picked="row-5"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => ({ icon: "realm", word: "Upgrade the Castle", onFix })}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  const storeCap = realm.laborStore(realm.castleLevel).toLocaleString("en-US");
  const tierLabor = MID_REALM.price(research.ROW_SUPPLY_YARD, 5).labor.toLocaleString("en-US");
  expect(host.textContent).toContain(words.researchTree.store(storeCap, tierLabor, "Kingdom"));
  expect(host.querySelector("[data-node='row-5'] button[aria-label^='Upgrade ']")).toBeNull();
  expect(host.querySelector<HTMLButtonElement>("button[aria-label='Upgrade Supply yard']")?.disabled).toBe(true);
  expect(
    [...host.querySelectorAll<HTMLButtonElement>("[data-research-footer] button")].map((each) => each.disabled),
  ).toEqual([false, true]);
  act(() => button(/Upgrade the Castle/)!.click());
  expect(onFix).toHaveBeenCalledOnce();
});

it("states why each locked or short row is held back in plain words without repeating its button", () => {
  const early = readResearchTree(EARLY_REALM);
  const wellLearned = readResearchTree({
    ...EARLY_REALM,
    learned: { [research.ROW_LORE]: { tier: research.LORE_WELLS } },
  });
  const fixFor = (need: TreeNode["needs"][number]) => {
    if (need.kind === "level") return { icon: "realm" as const, word: "Upgrade the Castle", onFix: vi.fn() };
    if (need.kind === "stands") return { icon: need.icon, word: `Build a ${need.building}`, onFix: vi.fn() };
    if (need.kind === "tier") return { icon: need.icon, word: need.node, onFix: vi.fn() };
    return undefined;
  };
  act(() =>
    root.render(
      <ResearchPanel
        nodes={wellLearned}
        picked="shrine"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={fixFor}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={EARLY_REALM.castleLevel}
      />,
    ),
  );
  const shrineRow = host.querySelector("[data-node='shrine']")!;
  expect(shrineRow.querySelector("[data-lock-reason]")?.textContent).toBe(
    words.researchTree.needsLevel(rankName(research.SHRINE_LORE_LEVEL)),
  );
  const shrineChoice = host.querySelector("[data-lab='node-choice']")!;
  const shrineReason = shrineChoice.querySelector("[data-lock-reason]")!.textContent;
  const shrineButton = shrineChoice.querySelector<HTMLButtonElement>("[data-research-footer] button")!.textContent;
  expect(shrineReason).toBe(words.researchTree.needsLevel(rankName(research.SHRINE_LORE_LEVEL)));
  expect(shrineButton).toBe(words.researchTree.levelUpCastle);
  expect(shrineReason).not.toBe(shrineButton);

  const city = readResearchTree({ ...EARLY_REALM, castleLevel: 1 });
  act(() =>
    root.render(
      <ResearchPanel
        nodes={city}
        picked={`row-${research.ROW_CONSCRIPTION}`}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={fixFor}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={1}
      />,
    ),
  );
  const standingReason = host.querySelector("[data-lab='node-choice'] [data-lock-reason]")!.textContent;
  const buildButton = host.querySelector<HTMLButtonElement>(
    "[data-lab='node-choice'] [data-research-footer] button",
  )!.textContent;
  expect(standingReason).toBe("Needs a Conscription Camp");
  expect(buildButton).toBe("Build a Conscription Camp");
  expect(standingReason).not.toBe(buildButton);

  act(() =>
    root.render(
      <ResearchPanel
        nodes={early}
        picked="well"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={fixFor}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={EARLY_REALM.castleLevel}
      />,
    ),
  );
  expect(host.querySelector("[data-lab='node-choice'] [data-lock-reason]")).toBeNull();
  expect(host.querySelector("[data-lab='node-choice'] .ui-price [data-short]")).not.toBeNull();
});

describe("the picked building's choice, at the panel's foot (the owner's pick C)", () => {
  const choice = () => host.querySelector("[data-lab='node-choice']");

  it("keeps what a finished node gives: the Shrine researched, a Farm at Legendary", () => {
    draw("shrine");
    expect(choice()!.textContent).toContain(`Shrine lore · ${words.researchTree.loreEffects.shrine}`);
    expect(choice()!.querySelector("[data-choice-description]")?.textContent).toBe(
      words.researchTree.loreDescriptions.shrine,
    );
    const legendaryFarm = readResearchTree({
      ...MID_REALM,
      learned: { ...MID_REALM.learned, 0: { tier: 5 } },
    });
    act(() =>
      root.render(
        <ResearchPanel
          nodes={legendaryFarm}
          picked="row-0"
          onPick={vi.fn()}
          sending={new Set()}
          fixFor={() => undefined}
          onResearch={vi.fn()}
          onClose={() => undefined}
          castleLevel={MID_REALM.castleLevel}
        />,
      ),
    );
    expect(choice()!.textContent).toContain(`Farm · ${outputPercent(5)}`);
  });

  it("stands after the whole tree, outside its scroll, with the price held against and Research", () => {
    draw("row-0");
    const tree = host.querySelector("[data-node]")!.closest(".overflow-y-auto")!;
    // Not inside the tree's scroll: no tile the tree scrolls to can push it out of view.
    expect(tree.contains(choice())).toBe(false);
    expect(tree.compareDocumentPosition(choice()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(choice()!.querySelector("[data-choice-summary]")?.textContent).toBe(
      `Farm · ${outputPercent(1)} → ${outputPercent(2)}`,
    );
    expect(host.querySelectorAll("button[aria-label='Upgrade Farm']")).toHaveLength(1);
    const price = nodes
      .find(({ key }) => key === "row-0")!
      .needs.filter(({ kind }) => kind === "essence" || kind === "labor");
    expect([...choice()!.querySelectorAll(".ui-price > span")].map((chip) => chip.hasAttribute("data-short"))).toEqual(
      price.map((need) => !need.met),
    );
  });

  it("says to click a node on a desktop and to tap one on a phone while none is picked, and opens on the tile tapped", () => {
    const prompt = () => host.querySelector(".research-bar-idle")?.textContent;
    layoutAt(false);
    draw(null);
    expect(prompt()).toBe(words.researchTree.promptPick.phone);
    layoutAt(true);
    act(() => root.unmount());
    root = createRoot(host);
    const onPick = vi.fn();
    draw(null, vi.fn(), onPick);
    expect(prompt()).toBe(words.researchTree.promptPick.desktop);
    expect(choice()).toBeNull();
    expect(host.querySelectorAll("[data-node]")).toHaveLength(nodes.length);
    act(() => host.querySelector<HTMLButtonElement>("[data-node='row-1']")!.click());
    expect(onPick).toHaveBeenLastCalledWith("row-1");
  });
});

it("shows the Farm's output step without a production formula", () => {
  draw("row-0");
  const lines = [...host.querySelectorAll("[data-lab='node-choice'] [data-choice-summary]")].map(
    (line) => line.textContent,
  );
  const farmStep = `${outputPercent(1)} → ${outputPercent(2)}`;
  expect(lines).toEqual([`Farm · ${farmStep}`]);
  expect(host.querySelector("[data-node='row-0'] [data-research-effect]")?.textContent).toBe(farmStep);
  expect(host.querySelector("[data-node='row-4'] [data-research-effect]")?.textContent).toBe(
    "2 wheat per troop → 1.8 wheat per troop (less)",
  );
  expect(host.querySelector("[data-lab='node-choice'] [title]")).toBeNull();
});

it("keeps the chosen Research action outside the tree scroll on every pick, including the initial Farm", () => {
  const Picking = () => {
    const [picked, setPicked] = useState<string | null>("row-0");
    return (
      <ResearchPanel
        nodes={nodes}
        picked={picked}
        onPick={setPicked}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={() => undefined}
        castleLevel={MID_REALM.castleLevel}
      />
    );
  };
  act(() => root.render(<Picking />));
  const scrolled: string[] = [];
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element) {
    const key = this.querySelector("[data-node]")?.getAttribute("data-node");
    if (key) scrolled.push(key);
  };
  try {
    for (const row of ["row-1", "row-5", "row-0"]) {
      act(() => host.querySelector<HTMLButtonElement>(`[data-node='${row}']`)!.click());
      const item = nodes.find(({ key }) => key === row)!;
      const choice = host.querySelector("[data-lab='node-choice']")!;
      expect(choice.textContent).toContain(item.name);
      expect(host.querySelector(".overflow-y-auto")!.contains(choice)).toBe(false);
      if (item.state === "ready") {
        expect(choice.querySelector("button[aria-label^='Upgrade ']")).not.toBeNull();
      } else {
        expect(choice.querySelector("[data-research-footer]")).not.toBeNull();
      }
    }
    expect(scrolled).toEqual(["row-1", "row-5", "row-0"]);
  } finally {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  }
});

it.each([0, 1, 2, 3, 4, 5])("shows the Supply yard's exact stamina gain at rank %s", (tier) => {
  const bar = (rank: number) =>
    words.researchTree.effects.logistics(formatFigure(MID_REALM.board.staminaBar + logisticsStamina(rank)));
  const label = tier < 5 ? `${bar(tier)} → ${bar(tier + 1)}` : bar(tier);
  const ranked = readResearchTree({
    ...MID_REALM,
    learned: { ...MID_REALM.learned, 5: { tier } },
  });
  act(() =>
    root.render(
      <ResearchPanel
        nodes={ranked}
        picked="row-5"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  const card = host.querySelector("[data-lab='node-choice']")!;
  const effect = card.querySelector("[data-choice-summary]")!;
  expect(saidWithGems(effect)).toBe(`Supply yard · ${label}`);
});

/** An element's words with each gem said by its name, as a screen reader reads the line. */
const saidWithGems = (element: Element): string => {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(".ui-tier").forEach((gem) => gem.replaceWith(gem.getAttribute("aria-label") ?? ""));
  return copy.textContent ?? "";
};

it("renders every generated research row", () => {
  const onPick = vi.fn();
  draw(null, vi.fn(), onPick);
  const renderedRows = [...host.querySelectorAll("[data-node]")].map((tile) => {
    act(() => (tile as HTMLButtonElement).click());
    return nodes.find((node) => node.key === onPick.mock.lastCall![0])!.row;
  });
  const catalogRows = Object.entries(research)
    .filter(([key]) => key.startsWith("ROW_"))
    .map(([, row]) => row);
  expect([...new Set(renderedRows)].sort((a, b) => a - b)).toEqual(catalogRows.sort((a, b) => a - b));
  expect(new Set(renderedRows).size).toBe(catalogRows.length);
});

it("keeps cards free of inline Upgrade buttons and routes upgrading through the single selected bottom bar", () => {
  const onResearch = vi.fn();
  const onPick = vi.fn();
  draw(null, onResearch, onPick);
  expect(host.querySelectorAll("[data-node] button")).toHaveLength(0);
  expect(host.querySelectorAll("[role='tab']")).toHaveLength(0);
  expect(host.querySelectorAll("button[aria-label^='Upgrade ']")).toHaveLength(0);
  act(() => host.querySelector<HTMLButtonElement>("[data-node='row-6']")!.click());
  expect(onPick).toHaveBeenCalledWith("row-6");

  const withBarracks = readResearchTree({
    ...MID_REALM,
    standing: { ...MID_REALM.standing, [research.ROW_KNIGHT_OATHS]: 1 },
  });
  act(() =>
    root.render(
      <ResearchPanel
        nodes={withBarracks}
        picked="row-6"
        onPick={onPick}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={onResearch}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  const cue = host.querySelector(".research-head__cue")!.textContent;
  expect([cue.includes(words.researchTree.states.done), cue.includes("18.3K")]).toEqual([true, false]);
  expect(host.querySelector("[data-era='1'][data-current-era]")).not.toBeNull();
  const upgrades = [...host.querySelectorAll<HTMLButtonElement>("button[aria-label='Upgrade Barracks Oath slots']")];
  expect(upgrades).toHaveLength(1);
  expect(upgrades[0]!.closest("[data-research-footer]")).not.toBeNull();
  expect(upgrades[0]!.dataset.kind).toBe("primary");
  act(() => upgrades[0]!.click());
  expect(onResearch).toHaveBeenCalledWith(expect.objectContaining<Partial<TreeNode>>({ key: "row-6", state: "ready" }));

  const laborShort = readResearchTree({
    ...MID_REALM,
    essence: 50_000,
    labor: 100,
    standing: { ...MID_REALM.standing, [research.ROW_KNIGHT_OATHS]: 1 },
  });
  act(() =>
    root.render(
      <ResearchPanel
        nodes={laborShort}
        picked="row-6"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  expect(host.querySelector("[data-lab='node-choice'] .ui-price [data-short]")).not.toBeNull();
});

it("renders the 3-track Era tree with measured SVG prerequisite links on desktop and phone", () => {
  const rectOf = (left: number, top: number, width: number, height: number): DOMRect =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
  const desktopRects: Record<string, DOMRect> = {
    canvas: rectOf(0, 0, 800, 400),
    well: rectOf(160, 260, 180, 80),
    shrine: rectOf(380, 260, 180, 80),
    spire: rectOf(600, 260, 180, 80),
  };
  const phoneRects: Record<string, DOMRect> = {
    canvas: rectOf(0, 0, 360, 500),
    well: rectOf(240, 40, 110, 120),
    shrine: rectOf(240, 180, 110, 120),
    spire: rectOf(240, 320, 110, 120),
  };
  let layout = desktopRects;
  const originalRect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this.hasAttribute("data-research-tree")) return layout.canvas!;
    const key = this.getAttribute("data-node");
    if (key && layout[key]) return layout[key]!;
    return rectOf(0, 0, 0, 0);
  };
  try {
    const onResearch = vi.fn();
    const onPick = vi.fn();
    draw("spire", onResearch, onPick);
    expect([...host.querySelectorAll("[data-era]")].map((el) => el.textContent)).toEqual([
      "ISettlement",
      "IICityCurrent",
      "IIIKingdom",
    ]);
    expect([...host.querySelectorAll("[data-branch]")].map((el) => el.getAttribute("data-branch"))).toEqual([
      "economy",
      "army",
      "castle",
    ]);
    const svg = host.querySelector("svg[data-research-links]");
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("viewBox")).toBe("0 0 800 400");
    expect(
      [...svg!.querySelectorAll("path[data-link]")].map((path) => [
        path.getAttribute("data-link"),
        path.getAttribute("data-link-state"),
        path.getAttribute("d"),
      ]),
    ).toEqual([
      ["well->shrine", "done", "M 340 300 C 360 300, 360 300, 380 300"],
      ["shrine->spire", "locked", "M 560 300 C 580 300, 580 300, 600 300"],
    ]);
    expect(host.querySelector("[data-node='row-0'] [data-pips]")?.getAttribute("data-pips")).toBe("5");
    expect(host.querySelector("[data-node='row-6'] [data-pips]")?.getAttribute("data-pips")).toBe("3");
    expect(host.querySelector("[data-node='well'] [data-pips]")?.getAttribute("data-pips")).toBe("1");
    expect(host.querySelectorAll("[data-node='row-0'] [data-pips] [data-filled]")).toHaveLength(1);
    const spireButtons = host.querySelectorAll<HTMLButtonElement>("button[aria-label='Upgrade Spire lore']");
    expect(spireButtons).toHaveLength(1);
    expect(spireButtons[0]!.closest("[data-lab='node-choice']")).not.toBeNull();
    expect(spireButtons[0]!.dataset.kind).toBe("primary");
    expect(spireButtons[0]!.disabled).toBe(true);
    act(() => spireButtons[0]!.click());
    expect(onResearch).not.toHaveBeenCalled();

    layout = phoneRects;
    const early = readResearchTree(EARLY_REALM);
    act(() =>
      root.render(
        <ResearchPanel
          nodes={early}
          picked={null}
          onPick={vi.fn()}
          sending={new Set()}
          fixFor={() => undefined}
          onResearch={vi.fn()}
          onClose={vi.fn()}
          castleLevel={EARLY_REALM.castleLevel}
        />,
      ),
    );
    const phoneSvg = host.querySelector("svg[data-research-links]")!;
    expect(phoneSvg.getAttribute("viewBox")).toBe("0 0 360 500");
    expect(
      [...phoneSvg.querySelectorAll("path[data-link]")].map((path) => [
        path.getAttribute("data-link"),
        path.getAttribute("data-link-state"),
        path.getAttribute("d"),
      ]),
    ).toEqual([
      ["well->shrine", "locked", "M 295 160 C 295 170, 295 170, 295 180"],
      ["shrine->spire", "locked", "M 295 300 C 295 310, 295 310, 295 320"],
    ]);

    layout = {
      ...phoneRects,
      shrine: rectOf(240, 180, 110, 90),
      spire: rectOf(240, 290, 110, 120),
    };
    act(() =>
      root.render(
        <ResearchPanel
          nodes={early}
          picked="shrine"
          onPick={vi.fn()}
          sending={new Set()}
          fixFor={() => undefined}
          onResearch={vi.fn()}
          onClose={vi.fn()}
          castleLevel={EARLY_REALM.castleLevel}
        />,
      ),
    );
    expect(host.querySelector("path[data-link='shrine->spire']")?.getAttribute("d")).toBe(
      "M 295 270 C 295 280, 295 280, 295 290",
    );
  } finally {
    Element.prototype.getBoundingClientRect = originalRect;
  }
});

it("draws each node on a phone as the shared small card: its short effect, and the locked look when it cannot be done now", () => {
  layoutAt(false);
  draw(null);
  for (const node of nodes) {
    const tile = host.querySelector(`[data-node='${node.key}']`)!;
    expect(tile.classList.contains("ui-card")).toBe(true);
    expect(tile.querySelector("[data-research-effect-short]")?.textContent).toBe(node.shortEffect);
    expect(tile.hasAttribute("data-locked")).toBe(node.state === "short" || node.state === "locked");
    expect([node.key, tile.querySelector(".ui-card__corner [data-icon]")?.getAttribute("data-icon") ?? null]).toEqual([
      node.key,
      node.state === "done" ? "check" : node.state === "locked" && node.tier === 0 ? "lock" : null,
    ]);
  }
});

it("marks a research done only when nothing is left to learn, and greys and blocks one the realm cannot pay for", () => {
  const broke = readResearchTree({ ...MID_REALM, essence: 0, labor: 0 });
  const short = broke.find((node) => node.state === "short" && node.tier > 0)!;
  expect(short).toBeDefined();
  const onResearch = vi.fn();
  act(() =>
    root.render(
      <ResearchPanel
        nodes={broke}
        picked={short.key}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={onResearch}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  for (const node of broke)
    expect([node.key, Boolean(host.querySelector(`[data-node='${node.key}'] [data-tone='done']`))]).toEqual([
      node.key,
      node.state === "done",
    ]);
  const verb = [...host.querySelectorAll<HTMLButtonElement>("[data-research-footer] button")].at(-1)!;
  expect(verb.disabled).toBe(true);
  act(() => verb.click());
  expect(onResearch).not.toHaveBeenCalled();
  expect(host.querySelector("[data-research-footer] .ui-price [data-short]")).not.toBeNull();
});

it("wears a node's tier as the kit's gem and its price as the kit's price, short where the realm cannot pay", () => {
  const broke = readResearchTree({ ...MID_REALM, essence: 717 });
  act(() =>
    root.render(
      <ResearchPanel
        nodes={broke}
        picked={null}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  const card = (node: TreeNode) => host.querySelector(`[data-node='${node.key}']`)!;
  const gems = broke.filter((node) => node.state !== "ready" && node.state !== "done" && node.tier > 0);
  expect(gems.length).toBeGreaterThan(0);
  for (const node of gems) {
    expect([node.key, card(node).querySelector(".ui-tier")?.getAttribute("data-tier")]).toEqual([
      node.key,
      String(node.tier),
    ]);
    expect(card(node).querySelector(".ui-state-chip")).toBeNull();
  }
  const priced = broke.filter((node) => node.state === "ready" || node.state === "short");
  const owed = (node: TreeNode) =>
    node.needs.flatMap((need) => ((need.kind === "essence" || need.kind === "labor") && need.need > 0 ? [need] : []));
  expect(priced.some((node) => owed(node).some((need) => !need.met))).toBe(true);
  for (const node of priced)
    expect([
      node.key,
      [...card(node).querySelectorAll(".ui-price > span")].map((price) => price.hasAttribute("data-short")),
    ]).toEqual([node.key, owed(node).map((need) => !need.met)]);
});

it("shows release-aware Spire rank requirements and real lore descriptions without hiding rank behind Shrine lore", () => {
  const early = readResearchTree(EARLY_REALM);
  act(() =>
    root.render(
      <ResearchPanel
        nodes={early}
        picked="spire"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={EARLY_REALM.castleLevel}
      />,
    ),
  );
  const choice = host.querySelector("[data-lab='node-choice']")!;
  expect(choice.querySelector("[data-choice-summary]")?.textContent).toBe(
    `Spire lore · ${words.researchTree.loreEffects.spire}`,
  );
  expect(choice.querySelector("[data-choice-description]")?.textContent).toBe(
    words.researchTree.loreDescriptions.spire,
  );
  expect(choice.textContent).not.toContain("Closed");
  const unmet = [...choice.querySelectorAll("[data-lock-reason]")].map((el) => el.textContent);
  expect(unmet).toContain(words.researchTree.needsFirst("Shrine lore"));
  expect(unmet).toContain(words.researchTree.needsLevel(rankName(research.SPIRE_LORE_LEVEL)));

  const kingdomWithoutShrine = readResearchTree({ ...EARLY_REALM, castleLevel: research.SPIRE_LORE_LEVEL });
  act(() =>
    root.render(
      <ResearchPanel
        nodes={kingdomWithoutShrine}
        picked="spire"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={research.SPIRE_LORE_LEVEL}
      />,
    ),
  );
  expect(host.querySelector("[data-lab='node-choice'] [data-met-requirement]")?.textContent).toBe(
    words.researchTree.rankMet(rankName(research.SPIRE_LORE_LEVEL)),
  );

  const release24Spire = kingdomWithoutShrine.map((item) =>
    item.key === "spire" ? { ...item, needs: item.needs.filter((need) => need.kind !== "level") } : item,
  );
  act(() =>
    root.render(
      <ResearchPanel
        nodes={release24Spire}
        picked="spire"
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={EARLY_REALM.castleLevel}
      />,
    ),
  );
  expect(host.querySelector("[data-lab='node-choice'] [data-met-requirement]")).toBeNull();
  expect(host.querySelector("[data-lab='node-choice']")?.textContent).not.toContain(
    rankName(research.SPIRE_LORE_LEVEL),
  );
});

it("lays a phone's research out as one scroll of rank bands, with no branch row over it and every node reachable", () => {
  layoutAt(false);
  draw(null);
  expect(host.querySelector("[data-branch-head]")).toBeNull();
  const drawn = [...host.querySelectorAll("[data-era-band] [data-node]")].map((node) => node.getAttribute("data-node"));
  expect(drawn.toSorted()).toEqual(nodes.map(({ key }) => key).toSorted());
});

it("keeps a desktop's branch tracks, each headed by its branch", () => {
  draw(null);
  expect([...host.querySelectorAll("[data-branch-head]")].map((head) => head.getAttribute("data-branch-head"))).toEqual(
    Object.keys(words.researchTree.branches),
  );
});

it("bands the mobile research tree by realm rank from RESEARCH_ERAS and marks locked ranks", () => {
  layoutAt(false);
  const early = readResearchTree(EARLY_REALM);
  act(() =>
    root.render(
      <ResearchPanel
        nodes={early}
        picked={null}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={EARLY_REALM.castleLevel}
      />,
    ),
  );
  const bands = [...host.querySelectorAll<HTMLElement>("[data-era-band]")];
  expect(bands.map((band) => Number(band.getAttribute("data-era-band")))).toEqual([...RESEARCH_ERAS]);
  expect(bands.map((band) => band.querySelector(".research-era-head__name")?.textContent)).toEqual(
    RESEARCH_ERAS.map((era) => rankName(era)),
  );
  expect(bands.map((band) => band.hasAttribute("data-current-era"))).toEqual([true, false, false]);
  expect(bands.map((band) => band.hasAttribute("data-era-locked"))).toEqual([false, true, true]);
  expect(bands[0]!.querySelector(".research-era-head__current")?.textContent).toBe(words.researchTree.currentEra);
  expect(
    [...bands[1]!.querySelectorAll("[data-node]")].map((node) => node.getAttribute("data-node")).toSorted(),
  ).toEqual(["shrine"]);
  expect(
    [...bands[2]!.querySelectorAll("[data-node]")].map((node) => node.getAttribute("data-node")).toSorted(),
  ).toEqual(
    [
      `row-${research.ROW_CONSCRIPTION}`,
      `row-${research.ROW_RATIONS}`,
      `row-${research.ROW_SUPPLY_YARD}`,
      "spire",
    ].toSorted(),
  );

  act(() =>
    root.render(
      <ResearchPanel
        nodes={nodes}
        picked={null}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  const midBands = [...host.querySelectorAll<HTMLElement>("[data-era-band]")];
  expect(midBands.map((band) => band.hasAttribute("data-current-era"))).toEqual([false, true, false]);
  expect(midBands.map((band) => band.hasAttribute("data-era-locked"))).toEqual([false, false, true]);
});
