import { armyAtItsSpire, expeditionSpires } from "@bibliothecadao/eternum";
import { getHexesWithinRadius, getNeighborHexes } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { MAP_SITES } from "@/config/map-sites";
import { chainOf, LAB_GAME, type LabScenario } from "@/testing/frontier/facts";
import { nonEmpty } from "@/testing/non-empty";
import panelRegistry from "@/ui/features/frontier/hud/panel-registry.json";
import { mapSite } from "@/ui/features/frontier/sites/map-site-plan";

import { STEP_SETS } from "../../../scripts/client-playtest/steps.mjs";
import { PICKED_ARMY } from "../../../scripts/client-playtest/steps/shared.mjs";
import { LANDING_SCENARIOS } from "../../../scripts/run-landing-playtest.mjs";
import { LAB_SCENARIOS } from "./lab-games";

type Need = { says: string; holds: (game: LabScenario) => boolean };
type SweepEntry = { scenario: string; action: string; label?: string; entityId?: number };

const GAME_ID = LAB_GAME.gameId;
const VEIL = 1;
const VEIL_SPIRE_REACH = 2;

const sameTile = (a: { col: number; row: number }, b: { col: number; row: number }) =>
  a.col === b.col && a.row === b.row;

const pickedArmyTile = (game: LabScenario) => game.store.entityOccupancy(GAME_ID, PICKED_ARMY);

const MAP_SITE_BY_SHEET = new Map(MAP_SITES.map(({ kind, occupier }) => [mapSite(kind).name, occupier]));

const ringOccupiers = (game: LabScenario): number[] => {
  const army = pickedArmyTile(game);
  if (!army) return [];
  const ring = getNeighborHexes(army.col, army.row);
  return [...game.store.rows("TileOccupancy")]
    .filter((tile) => ring.some((hex) => sameTile(hex, { col: Number(tile.col), row: Number(tile.row) })))
    .map((tile) => Number(tile.category));
};

const veilArrival = (game: LabScenario) => {
  const chain = chainOf(game);
  const command = { kind: "EnterDepth", fields: { explorer_id: `${PICKED_ARMY}`, depth: `${VEIL}` }, span: [] };
  const moved = game
    .answer(command, chain, game.startsAt)
    .find(
      ({ model, value }) => model === "TileOccupancy" && (value as { entity_id?: unknown })?.entity_id !== undefined,
    );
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

const ringHoldsOnlyWhatTheSweepOpens = (sheets: number): Need => ({
  says: `the ring round army ${PICKED_ARMY} holds the ${sheets} structure(s) the sweep opens there and no other: on a phone another site's sheet stays open over the ring, so the sweep never reaches them`,
  holds: (game) => ringOccupiers(game).length === sheets,
});

const siteInTheRing = (sheet: string): Need => ({
  says: `the ${sheet} the sweep opens stands in the ring round army ${PICKED_ARMY}`,
  holds: (game) => ringOccupiers(game).includes(MAP_SITE_BY_SHEET.get(sheet)!),
});

const entityOnMap = (entityId: number): Need => ({
  says: `entity ${entityId} stands on the map`,
  holds: (game) => Boolean(game.store.entityOccupancy(GAME_ID, entityId)),
});

const STEP_NEEDS: Record<string, Need> = {
  "pick-army": pickedArmyOnMap,
  "spire-card": pickedArmyAtItsSpire,
  "veil-look": spireBesideTheVeilArrival,
};

const sweepEntries = (Object.values(panelRegistry) as { local?: { kind: string } & SweepEntry }[])
  .map(({ local }) => local)
  .filter((local): local is { kind: string } & SweepEntry => local?.kind === "lab-game");

const sheetsTheSweepOpensBeside = (scenario: string) =>
  new Set(
    sweepEntries
      .filter((entry) => entry.scenario === scenario && entry.action === "open-neighbor-sheet")
      .map((entry) => entry.label ?? "any sheet"),
  ).size;

const SWEEP_NEEDS: Record<string, (entry: SweepEntry) => Need[]> = {
  "open-neighbor-sheet": (entry) => [
    ringHoldsOnlyWhatTheSweepOpens(sheetsTheSweepOpensBeside(entry.scenario)),
    ...(entry.label ? [siteInTheRing(entry.label)] : []),
  ],
  "open-structure": (entry) => [entityOnMap(entry.entityId!)],
  "open-enemy-army": (entry) => [pickedArmyOnMap, entityOnMap(entry.entityId!)],
  "open-spire": () => [pickedArmyAtItsSpire],
  "pick-army": () => [pickedArmyOnMap],
  "open-army": () => [pickedArmyOnMap],
  "open-reinforce": () => [pickedArmyOnMap],
  "trigger-army-lost": () => [pickedArmyOnMap],
  "open-deep-site": () => [pickedArmyOnMap],
  "open-place": () => [],
  "open-realm": () => [],
  "open-deploy": () => [],
  "open-today": () => [],
  "open-cart": () => [],
  "open-shop": () => [],
  "open-shop-confirm": () => [],
};

const stepSets = STEP_SETS as Record<string, { game?: { lab?: string }; steps: { name: string }[] }>;

const landingLists = (LANDING_SCENARIOS as string[]).map((list) => stepSets[list]!);

const landingNeeds = (scenario: string): Need[] =>
  landingLists
    .filter(({ game }) => game?.lab === scenario)
    .flatMap(({ steps }) => steps.flatMap(({ name }) => STEP_NEEDS[name] ?? []));

const sweepNeeds = (scenario: string): Need[] =>
  sweepEntries.flatMap((entry) => (entry.scenario === scenario ? (SWEEP_NEEDS[entry.action]?.(entry) ?? []) : []));

const labelledNeighbourSheets = sweepEntries.flatMap((entry) =>
  entry.action === "open-neighbor-sheet" && entry.label ? [entry.label] : [],
);

const playedScenarios = [
  ...new Set([...landingLists.map(({ game }) => game!.lab!), ...sweepEntries.map(({ scenario }) => scenario)]),
];

it("has a lab game for every step list that opens one", () => {
  const opened = Object.entries(stepSets).flatMap(([list, { game }]) => (game?.lab ? [`${list}: ${game.lab}`] : []));
  expect(nonEmpty(opened).filter((entry) => !LAB_SCENARIOS[entry.split(": ")[1]!])).toEqual([]);
});

describe("the lab games the landing and the panel sweep play", () => {
  it("names what each sweep action needs of its game", () => {
    expect(nonEmpty(sweepEntries.map(({ action }) => action)).filter((action) => !(action in SWEEP_NEEDS))).toEqual([]);
  });

  it("finds each sheet the sweep names beside an army through its map site's card", () => {
    expect(nonEmpty(labelledNeighbourSheets).filter((sheet) => !MAP_SITE_BY_SHEET.has(sheet))).toEqual([]);
  });

  it("checks only steps the landing still plays", () => {
    const played = new Set(landingLists.flatMap(({ steps }) => steps.map(({ name }) => name)));
    expect(nonEmpty(Object.keys(STEP_NEEDS)).filter((name) => !played.has(name))).toEqual([]);
  });

  it.each(playedScenarios)("%s holds what its steps rely on", (scenario) => {
    const game = LAB_SCENARIOS[scenario]!();
    const needs = new Map([...landingNeeds(scenario), ...sweepNeeds(scenario)].map((need) => [need.says, need]));
    expect([...needs.values()].filter((need) => !need.holds(game)).map(({ says }) => says)).toEqual([]);
  });
});
