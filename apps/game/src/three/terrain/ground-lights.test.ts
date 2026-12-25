import { Color } from "three";
import { expect, it } from "vitest";
import { GroundLights } from "./ground-lights";

const FIRE = { colour: new Color(1, 0.6, 0.2), reach: 6 };
const BETWEEN = Array.from({ length: 21 }, (_, step) => (step * 3) / 8);

it("passes from one fire's flicker to its neighbour's little by little, so no stripe stands between them", () => {
  const lights = new GroundLights();
  lights.set("structure:2", 0, 0, FIRE);
  lights.set("structure:7", 7.5, 0, FIRE);
  lights.follow(0, 0);
  const beats = BETWEEN.map((x) => lights.readBeat(x, 0));
  const wholeWay = Math.abs(beats.at(-1)! - beats[0]);
  const steps = beats.slice(1).map((beat, index) => Math.abs(beat - beats[index]));
  expect(wholeWay).toBeGreaterThan(0.5);
  expect(Math.max(...steps)).toBeLessThan(wholeWay / 4);
  lights.dispose();
});
