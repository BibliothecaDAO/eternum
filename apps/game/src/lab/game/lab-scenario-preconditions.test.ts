import { armyAtItsSpire, expeditionSpires } from "@bibliothecadao/eternum";
import { getHexesWithinRadius, getNeighborHexes } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { chainOf, LAB_GAME, type LabScenario } from "@/testing/frontier/facts";
import panelRegistry from "@/ui/features/frontier/hud/panel-registry.json";
import { mapSite, mapSiteKind } from "@/ui/features/frontier/sites/map-site-plan";

import { PICKED_ARMY, STEP_SETS } from "../../../scripts/client-playtest/steps.mjs";
import { LANDING_SCENARIOS } from "../../../scripts/run-landing-playtest.mjs";
import { LAB_SCENARIOS } from "./lab-games";

type Need = { says: string; holds: (game: LabScenario) => boolean };
type SweepEntry = { scenario: string; action: string; label?: string; anySheet?: boolean; entityId?: number };

const GAME_ID = LAB_GAME.gameId;
const VEIL = 1;
const VEIL_SPIRE_REACH = 2;

const sameTile = (a: { col: number; row: number }, b: { col: number; row: number }) =>
  a.col === b.col && a.row === b.row;

const pickedArmyTile = (game: LabScenario) => game.store.entityOccupancy(GAME_ID, PICKED_ARMY);

const sheetName = (category: number): string => {
  const kind = mapSiteKind(category);
  return kind ? mapSite(kind).name : `another structure (${category})`;
};

const ringSheets = (game: LabScenario): string[] => {
  const army = pickedArmyTile(game);
  if (!army) return [];
  const ring = getNeighborHexes(army.col, army.row);
  return [...game.store.rows("TileOccupancy")]
    .filter((tile) => ring.some((hex) => sameTile(hex, { col: Number(tile.col), row: Number(tile.row) })))
    .map((tile) => sheetName(Number(tile.category)))
    .sort();
};

const veilArrival = (game: LabScenario) => {
  const chain = chainOf(game);
  const command = { kind: "EnterDepth", fields: { explorer_id: `${PICKED_ARMY}`, depth: `${VEIL}` }, span: [] };
  const moved = game
    .answer(command, chain, game.startsAt)
    .find(({ model, value }) => model === "TileOccupancy" && (value as { entity_id?: unknown })?.entity_id !== undefined);
  return moved ? (moved.value as { col: number; row: number }) : null;
};

const pickedArmyOnMap: Need = {
  says: `army ${PICKED_ARMY} stands on the map`,
  holds: (game) => Boolean(pickedArmyTile(game)),
};

const pickedArmyAtItsSpire: Need = {
  says: `army ${PICKED_ARMY} stands at its Spire`,
  holds: (game) => Boolean(armyAtItsSpire(game.store, GAME_ID, PICKED_ARMY, game.startsAt)),
};

const spireBesideTheVeilArrival: Need = {
  says: `a Spire to the layer below the Veil stands within ${VEIL_SPIRE_REACH} tiles of where army ${PICKED_ARMY} lands`,
  holds: (game) => {
    const arrival = veilArrival(game);
    if (!arrival) return false;
    const near = getHexesWithinRadius(arrival.col, arrival.row, VEIL_SPIRE_REACH);
    return expeditionSpires(game.store, GAME_ID, game.startsAt).some(
      (spire) => spire.targetDepth === VEIL + 1 && near.some((hex) => sameTile(hex, spire)),
    );
  },
};

const ringHoldsOnly = (names: string[]): Need => ({
  says: `the ring round army ${PICKED_ARMY} opens ${names.join(" and ")} and no other sheet: on a phone another site's sheet stays open over the ring, so the sweep never reaches them`,
  holds: (game) => JSON.stringify(ringSheets(game)) === JSON.stringify([...names].sort()),
});

const ringHoldsOneSheet: Need = {
  says: `the ring round army ${PICKED_ARMY} holds one structure, so the first sheet it opens is that one`,
  holds: (game) => ringSheets(game).length === 1,
};

const entityOnMap = (entityId: number): Need => ({
  says: `entity ${entityId} stands on the map`,
  holds: (game) => Boolean(game.store.entityOccupancy(GAME_ID, entityId)),
});

const STEP_NEEDS: Record<string, Need> = {
  "pick-army": pickedArmyOnMap,
  "select-army": pickedArmyOnMap,
  "spire-card": pickedArmyAtItsSpire,
  "veil-look": spireBesideTheVeilArrival,
};

const sweepEntries = (Object.values(panelRegistry) as { local?: { kind: string } & SweepEntry }[])
  .map(({ local }) => local)
  .filter((local): local is { kind: string } & SweepEntry => local?.kind === "lab-game");

const neighbourLabels = (scenario: string) =>
  sweepEntries.flatMap((entry) => (entry.scenario === scenario && entry.label ? [entry.label] : []));

const SWEEP_NEEDS: Record<string, (entry: SweepEntry) => Need | null> = {
  "open-neighbor-sheet": (entry) => (entry.anySheet ? ringHoldsOneSheet : ringHoldsOnly(neighbourLabels(entry.scenario))),
  "open-structure": (entry) => entityOnMap(entry.entityId!),
  "open-spire": () => pickedArmyAtItsSpire,
  "pick-army": () => pickedArmyOnMap,
  "open-army": () => pickedArmyOnMap,
  "open-reinforce": () => pickedArmyOnMap,
  "trigger-army-lost": () => pickedArmyOnMap,
  "open-deep-site": () => pickedArmyOnMap,
  "open-place": () => null,
  "open-realm": () => null,
  "open-deploy": () => null,
  "open-today": () => null,
  "open-shop": () => null,
  "open-shop-confirm": () => null,
};

const stepSets = STEP_SETS as Record<string, { game?: { lab?: string }; steps: { name: string }[] }>;

const landingNeeds = (scenario: string): Need[] =>
  (LANDING_SCENARIOS as string[])
    .filter((list) => stepSets[list]!.game?.lab === scenario)
    .flatMap((list) => stepSets[list]!.steps.flatMap(({ name }) => STEP_NEEDS[name] ?? []));

const sweepNeeds = (scenario: string): Need[] =>
  sweepEntries.flatMap((entry) => (entry.scenario === scenario ? (SWEEP_NEEDS[entry.action]?.(entry) ?? []) : []));

const playedScenarios = [
  ...new Set([
    ...(LANDING_SCENARIOS as string[]).map((list) => stepSets[list]!.game!.lab!),
    ...sweepEntries.map(({ scenario }) => scenario),
  ]),
];

describe("the lab games the landing and the panel sweep play", () => {
  it("names what each sweep action needs of its game", () => {
    expect(sweepEntries.map(({ action }) => action).filter((action) => !(action in SWEEP_NEEDS))).toEqual([]);
  });

  it("checks only steps the landing still plays", () => {
    const played = new Set(Object.values(stepSets).flatMap(({ steps }) => steps.map(({ name }) => name)));
    expect(Object.keys(STEP_NEEDS).filter((name) => !played.has(name))).toEqual([]);
  });

  it.each(playedScenarios)("%s holds what its steps rely on", (scenario) => {
    const game = LAB_SCENARIOS[scenario]!();
    const needs = [...new Set([...landingNeeds(scenario), ...sweepNeeds(scenario)])];
    expect(needs.filter((need) => !need.holds(game)).map(({ says }) => says)).toEqual([]);
  });
});
