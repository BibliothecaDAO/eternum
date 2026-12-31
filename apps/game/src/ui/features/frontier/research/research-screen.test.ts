import { RESEARCH_ROWS } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { researchStamina } from "@bibliothecadao/eternum/troop-stamina";
import {
  languages,
  formatCharge,
  formatFigure,
  frontierTroopName,
  rankName,
  RealmLevels,
  TROOP_TYPES,
  TroopType,
} from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { buttonSeen, seenText } from "@/testing/frontier/drawn-sheet";
import { picturesOf } from "@/testing/game-interface";
import { compactIconUrl, iconUrl } from "@/ui/design-system/icon-meaning";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { reasonLine } from "@/ui/design-system/kit/reasons";
import { chooseLanguage } from "@/language";
import { words } from "@/ui/design-system/kit/words";

import { COMPLETE_ROWS_REALM, EARLY_REALM, MID_REALM } from "./progression-fixture";
import { researchReason } from "./research-reason";
import { researchScreen, type ResearchView } from "./research-screen";
import {
  type Need,
  readResearchTree,
  type RealmResearchFacts,
  RESEARCH_ERAS,
  researchActionName,
  researchEffectLine,
  type TreeNode,
} from "./research-tree";

const SPACES = {
  small: { width: 344, height: 360, look: hudLook("frontier", true) },
  phone: { width: 390, height: 640, look: hudLook("frontier", true) },
  tablet: { width: 804, height: 850, look: hudLook("frontier", true) },
  desktop: { width: 440, height: 760, look: hudLook("frontier", false, 12) },
  laptop: { width: 440, height: 720, look: hudLook("frontier", false, 14) },
};
const tree = words.researchTree;
const FIELDS = `row-${research.FIELDS_RESEARCH}`;
const STAMINA = `row-${research.STAMINA_RESEARCH}`;
const RATIONS = `row-${research.RATIONS_RESEARCH}`;

let surface: HTMLElement;
let drawn: UiView;
beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  drawn = new UiView(surface, kitOf(SPACES.phone.look).viewStyle);
});
afterEach(() => {
  drawn.dispose();
  surface.remove();
});

const show = (realm: RealmResearchFacts, given: Partial<ResearchView> = {}, on: keyof typeof SPACES = "desktop") => {
  const view: ResearchView = {
    nodes: readResearchTree(realm),
    picked: null,
    castleLevel: realm.castleLevel,
    sending: () => false,
    fixFor: () => undefined,
    perHour: () => undefined,
    pick: vi.fn(),
    troop: null,
    pickTroop: vi.fn(),
    research: vi.fn(),
    close: vi.fn(),
    ...given,
  };
  const space = SPACES[on];
  drawn.show(() => column([researchScreen(view, space)], space));
  return view;
};
const all = (selector: string) => [...surface.querySelectorAll<HTMLElement>(selector)];
const one = (selector: string) => surface.querySelector<HTMLElement>(selector);
const card = (key: string) => one(`[data-node="${key}"]`)!;
const footer = () => one("[data-research-footer]")!;
const verb = (node: TreeNode) =>
  footer().querySelector<HTMLButtonElement>(`[aria-label="${researchActionName(node)}"]`);
const nodeOf = (realm: RealmResearchFacts, key: string) => readResearchTree(realm).find((node) => node.key === key)!;
const said = (elements: readonly Element[]) => elements.map((element) => seenText(element));
const pricesIn = (within: Element) =>
  [...within.querySelectorAll('[role="img"][aria-label]')].map((price) => price.getAttribute("aria-label")!);

it.each(["phone", "tablet", "desktop"] as const)("draws every row once with its state on a %s", (form) => {
  const view = show(MID_REALM, {}, form);
  const { nodes } = view;
  const pictures = picturesOf(researchScreen(view, SPACES[form]));
  expect(pictures).toContain(compactIconUrl("spire"));
  expect(pictures).not.toContain(iconUrl("spire"));
  expect(Object.fromEntries(all("[data-node]").map(({ dataset }) => [dataset.node, dataset.state]))).toEqual(
    Object.fromEntries(nodes!.map(({ key, state }) => [key, state])),
  );
  expect(all("[data-node]")).toHaveLength(nodes!.length);
  expect(seenText(surface)).toContain(tree.ready(all('[data-state="ready"][data-node]').length));
  expect([...new Set(nodes!.map(({ row }) => row))].toSorted()).toEqual(RESEARCH_ROWS.toSorted());
});

it("picks the card pressed, and closes from its phone header", () => {
  const { pick, close } = show(MID_REALM, {}, "phone");
  card(STAMINA).click();
  expect(pick).toHaveBeenCalledWith(STAMINA);
  one(`button[aria-label="${words.close}"]`)?.click();
  expect(close).toHaveBeenCalled();
});

it("shows each available price on the tree before a choice", () => {
  const { nodes } = show(MID_REALM);
  for (const node of nonEmpty(nodes!)) {
    const prices = pricesIn(card(node.key)).filter((label) => label.includes(words.essence));
    const price = node.state === "ready" || node.state === "short";
    const short = node.state === "short" ? tree.states.short : undefined;
    expect(prices).toEqual(
      price ? [[formatCharge(node.essence!), words.essence, short].filter(Boolean).join(" ")] : [],
    );
  }
  expect(one('[data-lab="node-choice"]')).toBeNull();
});

it("researches the picked row from the one button at the foot, outside the tree's scroll", () => {
  const { research: order } = show(MID_REALM, { picked: FIELDS });
  const fields = nodeOf(MID_REALM, FIELDS);
  expect(one("[data-research-tree]")!.contains(footer())).toBe(false);
  verb(fields)!.click();
  expect(order).toHaveBeenCalledWith(expect.objectContaining({ key: FIELDS, row: research.FIELDS_RESEARCH }), null);
  expect(seenText(one("[data-choice-summary]")!)).toBe(`${tree.names.fields} · ${researchEffectLine(fields)}`);
  expect(seenText(one("[data-choice-description]")!)).toBe(fields.gives.line);
});

it("says why a locked row is held and offers the step that opens it in place of Upgrade", () => {
  const onFix = vi.fn();
  const fixFor = (need: Need) => (need.kind === "castle" ? { word: tree.levelUpCastle, onFix } : undefined);
  show(MID_REALM, { picked: STAMINA, fixFor });
  expect(said([...footer().querySelectorAll("[data-lock-reason]")])).toContain(
    tree.needsLevel(rankName(RealmLevels.Empire)),
  );
  expect(verb(nodeOf(MID_REALM, STAMINA))).toBeNull();
  buttonSeen(footer(), tree.levelUpCastle)!.click();
  expect(onFix).toHaveBeenCalledOnce();
});

it("holds a locked row's Upgrade when no step opens it", () => {
  const { research: order } = show(MID_REALM, { picked: STAMINA });
  const upgrade = verb(nodeOf(MID_REALM, STAMINA))!;
  upgrade.click();
  expect([upgrade.disabled, vi.mocked(order).mock.calls]).toEqual([true, []]);
});

it("marks a price the realm cannot pay beside Upgrade, says why, and holds the button", () => {
  const broke = { ...MID_REALM, essence: 0 };
  const short = readResearchTree(broke).find(({ state }) => state === "short")!;
  const { research: order } = show(broke, { picked: short.key });
  const price = pricesIn(footer()).filter((label) => label.endsWith(tree.states.short));
  expect(price).toHaveLength(1);
  verb(short)!.click();
  expect(order).not.toHaveBeenCalled();
  const need = short.needs.find(({ kind, met }) => kind === "essence" && !met)!;
  expect(said([...footer().querySelectorAll("[data-lock-reason]")])).toEqual([
    reasonLine(researchReason(need, () => undefined)),
  ]);
});

it("keeps what a finished row gives, with no button left", () => {
  show(COMPLETE_ROWS_REALM, { picked: RATIONS });
  const rations = nodeOf(COMPLETE_ROWS_REALM, RATIONS);
  expect(rations.state).toBe("done");
  expect(seenText(one("[data-choice-summary]")!)).toContain(researchEffectLine(rations));
  expect(seenText(footer())).toBe(tree.states.done);
  expect(footer().querySelector("button")).toBeNull();
});

it("names both a lore's rank and the lore before it, and the rank once met", () => {
  show(EARLY_REALM, { picked: "spire" });
  const kingdom = rankName(RealmLevels.Kingdom);
  expect(said([...footer().querySelectorAll("[data-lock-reason]")]).toSorted()).toEqual(
    [tree.needsFirst(nodeOf(EARLY_REALM, "shrine").name), tree.needsLevel(kingdom)].toSorted(),
  );
  show({ ...EARLY_REALM, castleLevel: RealmLevels.Kingdom }, { picked: "spire" });
  expect(said([...footer().querySelectorAll("[data-met-requirement]")])).toEqual([tree.rankMet(kingdom)]);
});

it.each([0, 6])("shows the exact stamina bar the next level gives at level %s", (level) => {
  const bar = (at: number) => tree.effects.stamina(formatFigure(MID_REALM.board.staminaBar + researchStamina(at)));
  const realm = {
    ...COMPLETE_ROWS_REALM,
    level: (row: number) => (row === research.STAMINA_RESEARCH ? level : COMPLETE_ROWS_REALM.level(row)),
  };
  show(realm, { picked: STAMINA });
  expect(seenText(one("[data-choice-summary]")!)).toBe(
    `${tree.names.stamina} · ${tree.step(bar(level), bar(level + 1))}`,
  );
});

it.each(["phone", "desktop"] as const)("shows current and next values without truncation on a %s", (form) => {
  const view = show(MID_REALM, {}, form);
  const { nodes } = view;
  const pictures = picturesOf(researchScreen(view, SPACES[form]));
  expect(pictures).toContain(compactIconUrl("spire"));
  expect(pictures).not.toContain(iconUrl("spire"));
  for (const node of nonEmpty(nodes!)) {
    const tile = card(node.key);
    const { now, next } = node.figure;
    const change = next ? words.figureStepPieces(now, next).join("") : now;
    expect(seenText(tile)).toContain(`${node.name}${change}${node.caption}`);
    expect(tile.querySelector("[data-cut-words]")).toBeNull();
  }
});

it("heads the ranks in order, the realm's own marked and the ones past it locked", () => {
  for (const form of ["phone", "desktop"] as const) {
    show(EARLY_REALM, {}, form);
    const heads = all("[data-era]");
    expect(heads.map(({ dataset }) => Number(dataset.era))).toEqual([...RESEARCH_ERAS]);
    expect(heads.map((head, era) => seenText(head).includes(rankName(era)))).toEqual(RESEARCH_ERAS.map(() => true));
    expect(heads.map((head) => head.hasAttribute("data-current-era"))).toEqual([true, false, false, false]);
    expect(heads.map((head) => head.hasAttribute("data-era-locked"))).toEqual([false, true, true, true]);
  }
});

const DOCTRINE = `row-${research.DOCTRINE_RESEARCH}`;
const doctrineRealm = (level: number, raisedTroop: TroopType | null): RealmResearchFacts => ({
  ...COMPLETE_ROWS_REALM,
  level: (row) => (row === research.DOCTRINE_RESEARCH ? level : COMPLETE_ROWS_REALM.level(row)),
  raisedTroop,
});
const raises = (percent: string, troop: TroopType) => tree.doctrine.raises(percent, frontierTroopName(troop)!);
const summary = () => seenText(one("[data-choice-summary]")!);

it("holds Training focus until a troop kind is picked, each of the three offered", () => {
  const realm = doctrineRealm(3, TroopType.Knight);
  const { research: order, pickTroop } = show(realm, { picked: DOCTRINE });
  expect(summary()).toBe([tree.names.doctrine, tree.level(3), raises("+30%", TroopType.Knight)].join(" · "));
  expect(said([...footer().querySelectorAll("[data-lock-reason]")])).toEqual([tree.doctrine.pick]);
  const held = verb(nodeOf(realm, DOCTRINE))!;
  expect(held.disabled).toBe(true);
  held.click();
  expect(order).not.toHaveBeenCalled();
  const kinds = [
    ...one(`[role="group"][aria-label="${tree.doctrine.kind}"]`)!.querySelectorAll<HTMLElement>("[aria-pressed]"),
  ];
  expect(said(kinds)).toEqual(TROOP_TYPES.map((troop) => frontierTroopName(troop)));
  expect(kinds.map((kind) => kind.getAttribute("aria-pressed"))).toEqual(["false", "false", "false"]);
  kinds[1]!.click();
  expect(pickTroop).toHaveBeenCalledWith(TROOP_TYPES[1]);
});

it.each([
  [0, null, TroopType.Knight, tree.step(tree.doctrine.none, raises("+10%", TroopType.Knight)), null],
  [3, TroopType.Knight, TroopType.Knight, tree.step("+30%", raises("+40%", TroopType.Knight)), null],
  [
    3,
    TroopType.Knight,
    TroopType.Archer,
    tree.step(tree.doctrine.raises("+30%", frontierTroopName(TroopType.Knight)!), raises("+40%", TroopType.Archer)),
    tree.doctrine.moves(frontierTroopName(TroopType.Knight)!, "+30%", frontierTroopName(TroopType.Archer)!, "+40%"),
  ],
])(
  "at level %s raising %s, picking %s says what changes and orders that kind",
  (level, raised, troop, effect, moves) => {
    const realm = doctrineRealm(level, raised);
    const { research: order } = show(realm, { picked: DOCTRINE, troop });
    expect(summary().endsWith(effect)).toBe(true);
    expect(said([...one('[data-lab="node-choice"]')!.querySelectorAll("[role=status]")])).toEqual(moves ? [moves] : []);
    verb(nodeOf(realm, DOCTRINE))!.click();
    expect(order).toHaveBeenCalledWith(expect.objectContaining({ key: DOCTRINE }), troop);
  },
);

it.each([
  [0, tree.step("0%", tree.effects.homecoming("3%")), tree.reaches("3%")],
  [4, tree.step("12%", tree.effects.homecoming("15%")), tree.reaches("15%")],
  [33, tree.step("99%", tree.effects.homecoming("100%")), tree.reaches("100%")],
])(
  "says what share of the troops Troop recovery brings back at level %s, never past all of them",
  (level, long, short) => {
    const HOMECOMING = `row-${research.HOMECOMING_RESEARCH}`;
    const realm = {
      ...COMPLETE_ROWS_REALM,
      level: (row: number) => (row === research.HOMECOMING_RESEARCH ? level : COMPLETE_ROWS_REALM.level(row)),
    };
    show(realm, { picked: HOMECOMING });
    expect(summary().endsWith(long)).toBe(true);
    expect(seenText(card(HOMECOMING))).toContain(short);
  },
);

it("finishes Troop recovery once every troop comes home, with nothing left to buy", () => {
  const HOMECOMING = `row-${research.HOMECOMING_RESEARCH}`;
  const allHome = Math.ceil(10_000 / COMPLETE_ROWS_REALM.board.homecomingStepBps);
  const realm = {
    ...COMPLETE_ROWS_REALM,
    level: (row: number) => (row === research.HOMECOMING_RESEARCH ? allHome : COMPLETE_ROWS_REALM.level(row)),
  };
  const node = nodeOf(realm, HOMECOMING);
  expect([node.state, node.nextLevel, node.essence, node.needs]).toEqual(["done", undefined, undefined, []]);
  show(realm, { picked: HOMECOMING });
  expect(summary().endsWith(tree.effects.homecoming("100%"))).toBe(true);
  expect(footer().querySelectorAll("button")).toHaveLength(0);
  expect(seenText(card(HOMECOMING))).toContain(`100%${tree.caption.homecoming}${tree.states.done}`);
});

it.each(languages)("keeps research names, effects and prerequisites whole in %s", async (language) => {
  await chooseLanguage(language);
  try {
    for (const space of ["small", "phone", "tablet", "laptop", "desktop"] as const) {
      const { nodes } = show(MID_REALM, {}, space);
      for (const node of nonEmpty(nodes!)) {
        const tile = card(node.key);
        expect(seenText(tile)).toContain(node.name);
        expect([...tile.querySelectorAll("[data-cut-words]")].map((part) => part.textContent)).toEqual([]);
      }
    }
  } finally {
    await chooseLanguage("en");
  }
});
