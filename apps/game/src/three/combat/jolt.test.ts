import { Group } from "three";
import { afterEach, expect, it } from "vitest";

import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { Jolt } from "./jolt";

const standing = () => {
  const figure = new Group();
  const body = new Group();
  body.position.z = 0.5;
  figure.scale.setScalar(2);
  figure.position.set(3, 0, 4);
  figure.add(body);
  return { figure, body, jolt: new Jolt(figure) };
};

afterEach(() => useWorldAppearanceStore.setState({ reducedMotion: false }));

it("pushes a struck figure back from its foe, then sets it where it stood, its place on the map untouched", () => {
  const { figure, body, jolt } = standing();
  jolt.update(0.05);
  expect(body.position.z).toBe(0.5);
  jolt.start();
  jolt.update(0.05);
  expect(body.position.z).toBeCloseTo(0.41);
  jolt.update(0.1);
  expect(body.position.z).toBeCloseTo(0.455);
  jolt.update(0.3);
  expect(body.position.z).toBe(0.5);
  expect(figure.position.toArray()).toEqual([3, 0, 4]);
});

it("leaves a struck figure still for a player who asked for less motion", () => {
  useWorldAppearanceStore.setState({ reducedMotion: true });
  const { body, jolt } = standing();
  jolt.start();
  jolt.update(0.05);
  expect(body.position.z).toBe(0.5);
});
