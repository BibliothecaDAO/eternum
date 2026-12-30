import { aspectName, formatExact, sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getGameModeConfig } from "@/config/game-modes";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import {
  type ArmyPlate,
  type MapPlate,
  plateTint,
  plateTroopCategory,
  type StructurePlate,
} from "@/three/map-plates/map-plate-model";
import { hudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl, orderMeaning, mapPortraitUrl } from "@/ui/design-system/icon-meaning";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { GAME_FAMILIES } from "../../../../../../../config/source/common/native-preset-modes";

import { mapLabelDrawing } from "./map-label-drawing";
import { tokenReading } from "./token-reading";

const look = hudLook("frontier", false);
const { faceOf } = mapLabelDrawing(getGameModeConfig(GAME_FAMILIES.frontier).id);
beforeAll(giveTestPageAnInterfaceSurface);
const drawnLabels: (() => void)[] = [];
afterEach(() => drawnLabels.splice(0).forEach((clear) => clear()));

const drawnAs = (view: "token" | "compact" | "open") => (plate: MapPlate) => {
  const { surface, clear } = drawPart(look, faceOf(plate, view, false));
  drawnLabels.push(clear);
  return surface.querySelector<HTMLElement>("[data-label-face]")!;
};
const token = drawnAs("token");
const opened = drawnAs("open");
const wordsOf = (face: HTMLElement) =>
  [...face.querySelectorAll("span")]
    .flatMap((each) => (each.children.length ? [] : [each.textContent]))
    .filter(Boolean);
const combatOf = (face: HTMLElement) =>
  [...face.querySelectorAll<HTMLElement>("[data-combat-mark]")].map((mark) => mark.dataset.combatMark);

const nodesIn = (node: UiNode): UiNode[] => [node, ...(node.kind === "box" ? node.children.flatMap(nodesIn) : [])];
const paintingsOf = (plate: MapPlate) =>
  nodesIn(faceOf(plate, "token", false)).flatMap((node) => (node.kind === "image" ? [node.url] : []));
const dashesOf = (plate: MapPlate) =>
  nodesIn(faceOf(plate, "token", false)).filter((node) => node.kind === "box" && node.paint?.borderDash);

const army: ArmyPlate = {
  kind: "army",
  relation: "enemy",
  owner: "Tamsin",
  homeName: "Niziz",
  troops: { type: "paladin", tier: 3, count: 1400 },
  stamina: { current: 30, max: 120, perExplore: 20 },
};

const realm: StructurePlate = {
  kind: "structure",
  relation: "enemy",
  owner: "Moonhand",
  name: "Xeswet",
  named: true,
  guards: [
    { type: "archer", tier: 1, count: 516 },
    { type: "paladin", tier: 3, count: 638 },
  ],
  arrivals: [],
  icon: "realm",
};

const rift: StructurePlate = {
  ...realm,
  relation: "neutral",
  owner: "The Vanguard",
  name: "Rift",
  named: false,
  place: "Duskmere",
  reward: "1,200 Essence",
  holding: { amount: 1200, unit: "Essence" },
  guards: [{ type: "knight", tier: 2, count: 300 }],
  icon: "rift",
};

describe("a thing's token, its plate closed (the owner's 2026-10-19 pick: tokens)", () => {
  it("reads an army's tier, troops and stamina, a structure's strongest guard tier and whole guard", () => {
    expect(tokenReading(army)).toMatchObject({
      strength: { tier: 3, count: 1400 },
      stamina: { current: 30, max: 120, perExplore: 20 },
      undefended: false,
    });
    expect(tokenReading(realm)).toMatchObject({ strength: { tier: 3, count: 1154 }, stamina: null, undefended: false });
    expect(tokenReading(rift)).toEqual({
      icon: "rift",
      strength: { tier: 2, count: 300 },
      beast: null,
      undefended: false,
      combat: { label: wordTable.combatMark.blade, icon: "combat-blade" },
      stamina: null,
      mark: null,
      crest: null,
      distance: null,
    });
  });

  it("marks on its disk how it fights: an army's troops, a structure's guard that an attacker meets first", () => {
    const mark = (plate: ArmyPlate | StructurePlate) => tokenReading(plate).combat?.label;
    expect(mark(army)).toBe(wordTable.combatMark.blade);
    expect(mark({ ...army, troops: { ...army.troops, type: "archer" } })).toBe(wordTable.combatMark.bow);
    expect(mark({ ...army, troops: { ...army.troops, type: "knight" } })).toBe(wordTable.combatMark.blade);
    expect(mark(realm)).toBe(wordTable.combatMark.blade);
    expect(mark({ ...realm, guards: [...realm.guards!].reverse() })).toBe(wordTable.combatMark.bow);
    expect(mark({ ...realm, guards: [] })).toBeUndefined();
    expect(mark({ ...realm, guards: null })).toBeUndefined();
    expect(combatOf(token({ ...rift, guards: [{ type: "archer", tier: 1, count: 9 }] }))).toEqual([
      wordTable.combatMark.bow,
    ]);
  });

  it("wears its holder's Aspect as the crest on the disk's corner, never an Order", () => {
    const crested = paintingsOf({ ...rift, crest: 3 });
    expect(crested).toContain(iconUrl(aspectMeaning(3)));
    expect(crested).not.toContain(iconUrl(orderMeaning(3)));
  });

  it("wears a Deep site's hexes from the viewer's gate on the disk's other corner, and says them in words", () => {
    const distanceOf = (face: HTMLElement) => face.querySelector("[data-distance]")?.textContent;
    const site = token({ ...rift, crest: 3, distance: 1204 });
    expect(distanceOf(site)).toBe("1,204");
    expect(site.getAttribute("aria-label")).toBe(
      `${wordTable.combatMark.blade}, T2 300, ${wordTable.deep.fromGate(1204)}`,
    );
    expect(distanceOf(token({ ...rift, distance: 0 }))).toBe("0");
    expect(distanceOf(token(rift))).toBeUndefined();
    const held: StructurePlate = {
      ...realm,
      crest: 2,
      distance: 12,
      guards: [{ type: "archer", tier: null, count: 900 }],
    };
    const wild: StructurePlate = {
      ...rift,
      distance: 12,
      guards: [{ type: "knight", tier: null, count: 300, beast: "wyvern" }],
      icon: "beast-wyvern",
    };
    for (const view of ["token", "compact"] as const) {
      const garrison = drawnAs(view)(held);
      const beast = drawnAs(view)(wild);
      expect(distanceOf(garrison)).toBe("12");
      expect(distanceOf(beast)).toBe("12");
      expect(combatOf(garrison)).toEqual([]);
      expect(combatOf(beast)).toEqual([wordTable.combatMark.blade]);
    }
  });

  it("wears an army's Aspect as the crest on its disk, beside its count", () => {
    expect(paintingsOf({ ...army, crest: 2 })).toContain(iconUrl(aspectMeaning(2)));
    expect(wordsOf(token({ ...army, crest: 2 }))).toContain("1,400");
    expect(paintingsOf(army)).not.toContain(iconUrl(aspectMeaning(2)));
  });

  it("tells an undefended structure from a Frontier realm, which has no guard to tell", () => {
    expect(tokenReading({ ...realm, guards: [] })).toMatchObject({ strength: null, undefended: true });
    expect(tokenReading({ ...realm, guards: null })).toMatchObject({ strength: null, undefended: false });
  });

  it("writes a token's tier chip and count under its pin; a site's, its guard alone", () => {
    expect(wordsOf(token(army))).toEqual(["T3", "1,400"]);
    expect(wordsOf(token(rift))).toEqual(["T2", "300"]);
    expect(wordsOf(token({ ...rift, icon: "camp", holding: { amount: 650, unit: "Labor" } }))).toEqual(["T2", "300"]);
    expect(dashesOf({ ...realm, guards: [] })).toHaveLength(1);
    expect(dashesOf(realm)).toEqual([]);
    expect(wordsOf(token({ ...realm, guards: [] }))).toEqual([]);
  });

  it("carries its player's initial on its disk to a watching viewer, and is drawn in its seat's colour", () => {
    const watched = { ...army, watched: { seat: 8, colour: "#5f6fa1", mark: { letter: "T", ink: "light" as const } } };
    const seated = token(watched);
    expect(wordsOf(seated)).toEqual(["T", "T3", "1,400"]);
    expect(seated.dataset.tint).toBe("rgb(95 111 161 / 1)");
    const nobody = { ...rift, watched: { seat: null, colour: "#b9b1a1", mark: null } };
    expect(wordsOf(token(nobody))).toEqual(["T2", "300"]);
  });

  it("writes a Frontier army's and guard's count alone, with no tier chip", () => {
    const scouts: ArmyPlate = { ...army, troops: { type: "paladin", tier: null, count: 505 } };
    const camp: StructurePlate = { ...rift, guards: [{ type: "knight", tier: null, count: 300 }] };
    expect(wordsOf(token(scouts))).toEqual(["505"]);
    expect(wordsOf(token(camp))).toEqual(["300"]);
    expect(token(scouts).getAttribute("aria-label")).toBe(
      `${scouts.owner}, ${sharedWords.frontierTroopNames[plateTroopCategory(scouts.troops.type)].other}, ${wordTable.combatMark.blade}, 505, Stamina 25%`,
    );
    for (const view of ["token", "compact"] as const) {
      expect(wordsOf(drawnAs(view)(scouts))).toEqual(["505"]);
      for (const target of [false, true])
        expect(
          nodesIn(faceOf(scouts, view, false, target)).flatMap((node) => (node.kind === "image" ? [node.url] : [])),
        ).toEqual([mapPortraitUrl.Paladin, iconUrl("combat-blade")]);
    }
  });

  it.each(["own", "ally", "enemy"] as const)(
    "marks %s troops and garrisons with the side and only names enemy factions",
    (relation) => {
      const unit: ArmyPlate = { ...army, relation, crest: 2, troops: { type: "archer", tier: null, count: 500 } };
      const icons = [mapPortraitUrl.Archer, iconUrl("combat-bow")];
      expect(paintingsOf(unit)).toEqual(relation === "enemy" ? [...icons, iconUrl(aspectMeaning(2))] : icons);
      const guards: NonNullable<StructurePlate["guards"]> = [];
      for (const count of [100, 200, 300, 400]) {
        guards.push({ type: "knight", tier: null, count });
        const site: StructurePlate = { ...realm, relation, crest: 2, guards };
        const closed = token(site);
        const total = formatExact(guards.reduce((n, g) => n + g.count, 0));
        expect(wordsOf(closed)).toEqual(relation === "enemy" ? [aspectName(2), total] : [total]);
        const dots = nodesIn(faceOf(site, "token", false)).find(
          (node) => node.element?.attributes?.["data-guards-held"],
        );
        expect(dots?.kind === "box" && dots.children.map((dot) => dot.kind === "box" && dot.paint?.fill)).toEqual(
          guards.map(() => plateTint(site)),
        );
        expect(combatOf(closed)).toEqual([]);
        const hover = opened(site);
        expect(combatOf(hover)).toEqual([]);
        expect([...hover.querySelectorAll("[data-count]")].map((node) => node.textContent)).toEqual(
          guards.toReversed().map((g) => String(g.count)),
        );
      }
    },
  );

  it("says its reading in words: how it fights, strength, stamina; undefended", () => {
    const said = (plate: MapPlate) => token(plate).getAttribute("aria-label");
    expect(said(army)).toBe(`${wordTable.combatMark.blade}, T3 1,400, Stamina 25%`);
    expect(said(rift)).toBe(`${wordTable.combatMark.blade}, T2 300`);
    expect(said({ ...realm, guards: [] })).toBe(wordTable.undefended);
  });
});

describe("a plate opened", () => {
  it("marks each troop stack's painting with how it fights, as its token did", () => {
    expect(combatOf(opened(realm))).toEqual([wordTable.combatMark.blade, wordTable.combatMark.bow]);
    expect(combatOf(opened(army))).toEqual([wordTable.combatMark.blade]);
  });
});

it("keeps the compact count in the army's colour until picked in gold", () => {
  const countColours = (selected: boolean) =>
    nodesIn(faceOf(army, "number", selected)).flatMap((node) => (node.kind === "text" ? [node.color] : []));
  expect(countColours(true)).toEqual([look.tone.bright]);
  expect(countColours(false)).toEqual([plateTint(army)]);
});
