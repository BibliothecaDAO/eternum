import { Vector3 } from "three";
import { afterEach, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { configureEndgameField, endgameDome, endgameReach, isWhollyUnderEndgameMist, resetEndgameField } from "./field";
import { planGameEnd, type EndgameHex } from "./plan";
import { ENDGAME_SEQUENCE, endgameFrame } from "./sequence";

const tiles = Array.from({ length: 400 }, (_, i) => ({ col: i % 20, row: Math.floor(i / 20), occupied: false }));
const spire = { col: 3, row: 10 };
const sparedNearTheSpire = { col: 5, row: 10 };
const spared = { col: 16, row: 10 };
const besideSpared = { col: 15, row: 10 };
const plan = planGameEnd(tiles, [spire], spared)!;
const ground = ({ col, row }: EndgameHex) => {
  const { x, z } = terrainHexToWorld(col, row);
  return new Vector3(x, 0, z);
};
const moments = Array.from({ length: ENDGAME_SEQUENCE.duration * 20 + 1 }, (_, step) => step / 20);
const at = (seconds: number) => {
  configureEndgameField(plan, endgameFrame(seconds), [ground(spire)]);
  return {
    dome: endgameDome.value,
    reach: endgameReach.value,
    besideFallen: isWhollyUnderEndgameMist(ground(besideSpared), besideSpared),
  };
};

afterEach(resetEndgameField);

it("raises the spared realm's dome as the veil's front reaches it, a little before, not when its shadow does, and keeps it up once the Mist settles", () => {
  const story = moments.map(at);
  const raised = story.findIndex(({ dome }) => dome > 0);
  const fallen = story.findIndex(({ besideFallen }) => besideFallen);
  const domeEdge =
    ground(spire).distanceTo(ground(spared)) - ENDGAME_SEQUENCE.domeRadius - ENDGAME_SEQUENCE.turbulence / 2;
  expect(story[0]).toMatchObject({ dome: 0, besideFallen: false });
  expect(raised).toBeGreaterThan(0);
  expect(story[raised]!.reach).toBeGreaterThan(domeEdge - ENDGAME_SEQUENCE.domeLead - 1);
  expect(fallen).toBeGreaterThan(raised);
  expect(nonEmpty(story.slice(fallen)).every(({ dome }) => dome === 1)).toBe(true);
  expect(story.at(-1)).toMatchObject({ dome: 1, besideFallen: true });
});

it("raises no dome before the burst, even over a realm beside the spire", () => {
  const near = planGameEnd(tiles, [spire], sparedNearTheSpire)!;
  const before = moments.filter((seconds) => seconds < ENDGAME_SEQUENCE.burstAt);
  const raised = before.map((seconds) => {
    configureEndgameField(near, endgameFrame(seconds), [ground(spire)]);
    return endgameDome.value;
  });
  expect(new Set(raised)).toEqual(new Set([0]));
  configureEndgameField(near, endgameFrame(ENDGAME_SEQUENCE.duration), [ground(spire)]);
  expect(endgameDome.value).toBe(1);
});

it("raises no dome when the Mist spares no realm", () => {
  const unspared = planGameEnd(tiles, [spire], null)!;
  configureEndgameField(unspared, endgameFrame(ENDGAME_SEQUENCE.duration), [ground(spire)]);
  expect(endgameDome.value).toBe(0);
  expect(isWhollyUnderEndgameMist(ground(spared), spared)).toBe(true);
});
