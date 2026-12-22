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
import { formatFigure, rankName, RealmLevels } from "@bibliothecadao/types";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RESEARCH_ROWS } from "@bibliothecadao/eternum";
import { researchStamina } from "@bibliothecadao/eternum/troop-stamina";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";

import { COMPLETE_ROWS_REALM, EARLY_REALM, MID_REALM } from "./progression-fixture";
import { ResearchPanel } from "./research-panel";
import { CastleResearch } from "../upgrade/castle-view";
import {
  readResearchTree,
  RESEARCH_ERAS,
  researchEffectLine,
  type RealmResearchFacts,
  type TreeNode,
} from "./research-tree";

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

const FIELDS = `row-${research.FIELDS_RESEARCH}`;
const TOOLS = `row-${research.TOOLS_RESEARCH}`;
const STAMINA = `row-${research.STAMINA_RESEARCH}`;
const RATIONS = `row-${research.RATIONS_RESEARCH}`;
const OATH_SLOTS = `row-${research.OATH_SLOTS_RESEARCH}`;
const CONSCRIPTION = `row-${research.CONSCRIPTION_RESEARCH}`;
const at = (realm: RealmResearchFacts, row: number, level: number): RealmResearchFacts => ({
  ...realm,
  level: (each) => (each === row ? level : realm.level(each)),
});
const upgrade = (name: string) => `button[aria-label='${words.researchTree.upgrade} ${name}']`;
const { names } = words.researchTree;

const nodes = readResearchTree(MID_REALM);
const draw = (picked: string | null, onResearch = vi.fn(), onPick = vi.fn(), onFix = vi.fn(), onClose = vi.fn()) =>
  act(() =>
    root.render(
      <ResearchPanel
        nodes={nodes}
        picked={picked}
        onPick={onPick}
        sending={new Set()}
        fixFor={(need) => (need.kind === "castle" ? { icon: "realm", word: "Upgrade the Castle", onFix } : undefined)}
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
  draw(FIELDS, vi.fn(), onPick);
  const renderedStates = Object.fromEntries(
    [...host.querySelectorAll("[data-node]")].map((tile) => [
      tile.getAttribute("data-node"),
      tile.getAttribute("data-state"),
    ]),
  );
  expect(renderedStates).toEqual(Object.fromEntries(nodes.map(({ key, state }) => [key, state])));
  expect(host.querySelectorAll("[role='dialog']")).toHaveLength(0);
  act(() => host.querySelector<HTMLElement>(`[data-node='${STAMINA}']`)!.click());
  expect(onPick).toHaveBeenCalledWith(STAMINA);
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

it("researches the next level of Fields", () => {
  const onResearch = vi.fn();
  draw(FIELDS, onResearch);
  act(() => host.querySelector<HTMLButtonElement>(upgrade(names.fields))!.click());
  expect(onResearch).toHaveBeenCalledWith(
    expect.objectContaining<Partial<TreeNode>>({ key: FIELDS, row: research.FIELDS_RESEARCH }),
  );
});

it("holds a locked node's verb, says why, and offers the step that opens it", () => {
  const onFix = vi.fn();
  act(() =>
    root.render(
      <ResearchPanel
        nodes={nodes}
        picked={STAMINA}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => ({ icon: "realm", word: "Upgrade the Castle", onFix })}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={MID_REALM.castleLevel}
      />,
    ),
  );
  expect(host.textContent).toContain(words.researchTree.needsLevel(rankName(RealmLevels.Empire)));
  expect(host.querySelector<HTMLButtonElement>(upgrade(names.stamina))?.disabled).toBe(true);
  expect(
    [...host.querySelectorAll<HTMLButtonElement>("[data-research-footer] button")].map((each) => each.disabled),
  ).toEqual([false, true]);
  act(() => button(/Upgrade the Castle/)!.click());
  expect(onFix).toHaveBeenCalledOnce();
});

it("states why each locked or short row is held back in plain words without repeating its button", () => {
  const early = readResearchTree(EARLY_REALM);
  const fixFor = (need: TreeNode["needs"][number]) =>
    need.kind === "castle"
      ? { icon: "realm" as const, word: words.researchTree.levelUpCastle, onFix: vi.fn() }
      : undefined;
  act(() =>
    root.render(
      <ResearchPanel
        nodes={early}
        picked={CONSCRIPTION}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={fixFor}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={EARLY_REALM.castleLevel}
      />,
    ),
  );
  const conscriptionCard = host.querySelector(`[data-node='${CONSCRIPTION}']`)!;
  expect(conscriptionCard.querySelector("[data-lock-reason]")?.textContent).toBe(
    words.researchTree.needsLevel(rankName(1)),
  );
  const conscriptionChoice = host.querySelector("[data-lab='node-choice']")!;
  const reason = conscriptionChoice.querySelector("[data-lock-reason]")!.textContent;
  const fixButton = conscriptionChoice.querySelector<HTMLButtonElement>("[data-research-footer] button")!.textContent;
  expect(reason).toBe(words.researchTree.needsLevel(rankName(1)));
  expect(fixButton).toBe(words.researchTree.levelUpCastle);
  expect(reason).not.toBe(fixButton);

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

  it("keeps what a finished node gives: the Shrine researched, Rations at its last level", () => {
    draw("shrine");
    expect(choice()!.textContent).toContain(`Shrine lore · ${words.researchTree.loreEffects.shrine}`);
    expect(choice()!.querySelector("[data-choice-description]")?.textContent).toBe(
      words.researchTree.loreDescriptions.shrine,
    );
    act(() =>
      root.render(
        <ResearchPanel
          nodes={readResearchTree(COMPLETE_ROWS_REALM)}
          picked={RATIONS}
          onPick={vi.fn()}
          sending={new Set()}
          fixFor={() => undefined}
          onResearch={vi.fn()}
          onClose={() => undefined}
          castleLevel={MID_REALM.castleLevel}
        />,
      ),
    );
    expect(choice()!.textContent).toContain(
      `${names.rations} · ${words.researchTree.level(19)} · ${words.researchTree.effects.rations("0.1")}`,
    );
    expect(choice()!.textContent).toContain(words.researchTree.states.done);
  });

  it("stands after the whole tree, outside its scroll, with the price held against and Research", () => {
    draw(FIELDS);
    const tree = host.querySelector("[data-node]")!.closest(".overflow-y-auto")!;
    // Not inside the tree's scroll: no tile the tree scrolls to can push it out of view.
    expect(tree.contains(choice())).toBe(false);
    expect(tree.compareDocumentPosition(choice()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(choice()!.querySelector("[data-choice-summary]")?.textContent).toBe(
      `${names.fields} · ${words.researchTree.level(1)} · ${words.researchTree.step(outputPercent(1), outputPercent(2))}`,
    );
    expect(host.querySelectorAll(upgrade(names.fields))).toHaveLength(1);
    const price = nodes.find(({ key }) => key === FIELDS)!.needs.filter(({ kind }) => kind === "essence");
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
    act(() => host.querySelector<HTMLButtonElement>(`[data-node='${TOOLS}']`)!.click());
    expect(onPick).toHaveBeenLastCalledWith(TOOLS);
  });
});

it("shows the output step of Fields without a production formula", () => {
  draw(FIELDS);
  const lines = [...host.querySelectorAll("[data-lab='node-choice'] [data-choice-summary]")].map(
    (line) => line.textContent,
  );
  const fieldsStep = words.researchTree.step(outputPercent(1), outputPercent(2));
  expect(lines).toEqual([`${names.fields} · ${words.researchTree.level(1)} · ${fieldsStep}`]);
  expect(host.querySelector(`[data-node='${FIELDS}'] [data-research-effect]`)?.textContent).toBe(fieldsStep);
  expect(host.querySelector(`[data-node='${RATIONS}'] [data-research-effect]`)?.textContent).toBe(
    researchEffectLine(nodes.find(({ key }) => key === RATIONS)!),
  );
  expect(host.querySelector("[data-lab='node-choice'] [title]")).toBeNull();
});

it("keeps the chosen Research action outside the tree scroll on every pick, including the first", () => {
  const Picking = () => {
    const [picked, setPicked] = useState<string | null>(FIELDS);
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
    for (const row of [TOOLS, STAMINA, FIELDS]) {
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
    expect(scrolled).toEqual([TOOLS, STAMINA, FIELDS]);
  } finally {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  }
});

it.each([0, 6])("shows the exact stamina bar the next level gives at Stamina level %s", (level) => {
  const bar = (at: number) =>
    words.researchTree.effects.stamina(formatFigure(MID_REALM.board.staminaBar + researchStamina(at)));
  act(() =>
    root.render(
      <ResearchPanel
        nodes={readResearchTree(at(COMPLETE_ROWS_REALM, research.STAMINA_RESEARCH, level))}
        picked={STAMINA}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={COMPLETE_ROWS_REALM.castleLevel}
      />,
    ),
  );
  expect(host.querySelector("[data-choice-summary]")!.textContent).toBe(
    `${names.stamina} · ${words.researchTree.level(level)} · ${words.researchTree.step(bar(level), bar(level + 1))}`,
  );
});

it("shows a row's level as its number, and asks Essence alone for the next", () => {
  act(() =>
    root.render(
      <ResearchPanel
        nodes={readResearchTree(COMPLETE_ROWS_REALM)}
        picked={FIELDS}
        onPick={vi.fn()}
        sending={new Set()}
        fixFor={() => undefined}
        onResearch={vi.fn()}
        onClose={vi.fn()}
        castleLevel={COMPLETE_ROWS_REALM.castleLevel}
      />,
    ),
  );
  expect(host.querySelector(`[data-node='${FIELDS}'] [data-level]`)?.textContent).toBe(words.researchTree.level(6));
  expect(host.querySelectorAll("[data-research-footer] .ui-price > span")).toHaveLength(1);
  expect(host.querySelector("[data-research-footer] .ui-price [data-icon='essence']")).not.toBeNull();
  for (const done of [RATIONS, OATH_SLOTS])
    expect(host.querySelector(`[data-node='${done}']`)?.getAttribute("data-state")).toBe("done");
});

it("renders every generated research row", () => {
  const onPick = vi.fn();
  draw(null, vi.fn(), onPick);
  const renderedRows = [...host.querySelectorAll("[data-node]")].map((tile) => {
    act(() => (tile as HTMLButtonElement).click());
    return nodes.find((node) => node.key === onPick.mock.lastCall![0])!.row;
  });
  expect([...new Set(renderedRows)].sort((a, b) => a - b)).toEqual(
    RESEARCH_ROWS.filter((row) => row !== research.DOCTRINE_RESEARCH && row !== research.HOMECOMING_RESEARCH).sort(
      (a, b) => a - b,
    ),
  );
});

it("keeps cards free of inline Upgrade buttons and routes upgrading through the single selected bottom bar", () => {
  const onResearch = vi.fn();
  const onPick = vi.fn();
  draw(null, onResearch, onPick);
  expect(host.querySelectorAll("[data-node] button")).toHaveLength(0);
  expect(host.querySelectorAll("[role='tab']")).toHaveLength(0);
  expect(host.querySelectorAll("button[aria-label^='Upgrade ']")).toHaveLength(0);
  act(() => host.querySelector<HTMLButtonElement>(`[data-node='${OATH_SLOTS}']`)!.click());
  expect(onPick).toHaveBeenCalledWith(OATH_SLOTS);

  act(() =>
    root.render(
      <ResearchPanel
        nodes={nodes}
        picked={OATH_SLOTS}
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
  const upgrades = [...host.querySelectorAll<HTMLButtonElement>(upgrade(names.oathSlots))];
  expect(upgrades).toHaveLength(1);
  expect(upgrades[0]!.closest("[data-research-footer]")).not.toBeNull();
  expect(upgrades[0]!.dataset.kind).toBe("primary");
  act(() => upgrades[0]!.click());
  expect(onResearch).toHaveBeenCalledWith(
    expect.objectContaining<Partial<TreeNode>>({ key: OATH_SLOTS, state: "ready" }),
  );

  act(() =>
    root.render(
      <ResearchPanel
        nodes={readResearchTree({ ...MID_REALM, essence: 100 })}
        picked={OATH_SLOTS}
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

it("renders the Era tree with measured SVG prerequisite links on desktop and phone", () => {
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
      `I${rankName(RealmLevels.Settlement)}`,
      `II${rankName(RealmLevels.City)}${words.researchTree.currentEra}`,
      `III${rankName(RealmLevels.Kingdom)}`,
      `IV${rankName(RealmLevels.Empire)}`,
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
    expect(host.querySelector(`[data-node='${FIELDS}'] [data-pips]`)).toBeNull();
    expect(host.querySelector(`[data-node='${OATH_SLOTS}'] [data-pips]`)?.getAttribute("data-pips")).toBe("2");
    expect(host.querySelector("[data-node='well'] [data-pips]")?.getAttribute("data-pips")).toBe("1");
    expect(host.querySelectorAll("[data-node='well'] [data-pips] [data-filled]")).toHaveLength(1);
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
      node.state === "done" ? "check" : node.state === "locked" && node.level === 0 ? "lock" : null,
    ]);
  }
});

it("marks a research done only when nothing is left to learn, and greys and blocks one the realm cannot pay for", () => {
  const broke = readResearchTree({ ...MID_REALM, essence: 0 });
  const short = broke.find((node) => node.state === "short" && node.level > 0)!;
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

it("wears a node's level as its number and its price as the kit's price, short where the realm cannot pay", () => {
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
  const levelled = broke.filter((node) => node.state !== "ready" && node.state !== "done" && node.level > 0);
  expect(levelled.length).toBeGreaterThan(0);
  for (const node of levelled)
    expect([node.key, card(node).textContent?.includes(words.researchTree.level(node.level))]).toEqual([
      node.key,
      true,
    ]);
  const priced = broke.filter((node) => node.state === "ready" || node.state === "short");
  const owed = (node: TreeNode) => node.needs.flatMap((need) => (need.kind === "essence" ? [need] : []));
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
  expect(unmet).toContain(words.researchTree.needsLevel(rankName(RealmLevels.Kingdom)));

  const kingdomWithoutShrine = readResearchTree({ ...EARLY_REALM, castleLevel: RealmLevels.Kingdom });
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
        castleLevel={RealmLevels.Kingdom}
      />,
    ),
  );
  expect(host.querySelector("[data-lab='node-choice'] [data-met-requirement]")?.textContent).toBe(
    words.researchTree.rankMet(rankName(RealmLevels.Kingdom)),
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
  expect(bands.map((band) => band.hasAttribute("data-current-era"))).toEqual([true, false, false, false]);
  expect(bands.map((band) => band.hasAttribute("data-era-locked"))).toEqual([false, true, true, true]);
  expect(bands[0]!.querySelector(".research-era-head__current")?.textContent).toBe(words.researchTree.currentEra);
  expect(
    [...bands[1]!.querySelectorAll("[data-node]")].map((node) => node.getAttribute("data-node")).toSorted(),
  ).toEqual([CONSCRIPTION, OATH_SLOTS, "shrine"].toSorted());
  expect(
    [...bands[2]!.querySelectorAll("[data-node]")].map((node) => node.getAttribute("data-node")).toSorted(),
  ).toEqual(["spire"]);
  expect(
    [...bands[3]!.querySelectorAll("[data-node]")].map((node) => node.getAttribute("data-node")).toSorted(),
  ).toEqual([STAMINA, RATIONS].toSorted());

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
  expect(midBands.map((band) => band.hasAttribute("data-current-era"))).toEqual([false, true, false, false]);
  expect(midBands.map((band) => band.hasAttribute("data-era-locked"))).toEqual([false, false, true, true]);
});
