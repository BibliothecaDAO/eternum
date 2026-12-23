import { Mesh, PlaneGeometry, Scene } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { expect, it } from "vitest";

import { compileWebGLShaders } from "@/three/test-utils/compile-webgl-shader";

import { MOODS } from "./moods";
import { MoodSky } from "./mood-sky";

const picturesOf = (mood: keyof typeof MOODS): number => {
  const scene = new Scene();
  new MoodSky(scene, MOODS[mood]);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = scene.backgroundNode as Node<"vec3">;
  return compileWebGLShaders(new Mesh(new PlaneGeometry(), material)).textures.length;
};

it("draws a cloud picture for a sky with clouds, and none for the hall's, which has no cloud", () => {
  expect(picturesOf("gold")).toBe(1);
  expect(picturesOf("candle")).toBe(0);
});
