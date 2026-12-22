import { configManager, type ExpeditionRules } from "@bibliothecadao/eternum";
import { BufferGeometry, Float32BufferAttribute, Mesh } from "three";
import { float, positionWorld, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groundMaterial } from "../managers/path-renderer";
import { compileWebGLFragmentShader, compileWebGLShaders } from "../test-utils/compile-webgl-shader";
import { setWorldOrigin, worldHexToWorld, worldOrigin } from "../world-origin";
import { createRingLines, MAP_RINGS, mistOfTheDark, placeMapRings } from "./map-rings";

const MAP_CENTER = 10_000;
const SPACING = 200;
const RULES = { spacing: SPACING } as ExpeditionRules;
const surfaceRow = (Math.floor(MAP_CENTER / SPACING / 4) + 1) * 4 * SPACING;
const middleOf = (depth: number) => ({
  col: Math.floor(MAP_CENTER / SPACING) * SPACING + SPACING / 2 - MAP_CENTER,
  row: surfaceRow + depth * SPACING + SPACING / 2 - MAP_CENTER,
});

describe("the rings drawn on the map", () => {
  const lines = createRingLines();
  const opening = worldOrigin();
  beforeEach(() => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(MAP_CENTER);
  });
  afterEach(() => {
    setWorldOrigin(opening);
    placeMapRings(MAP_RINGS, lines, null);
  });

  it("stand round the middle of each layer's map in a glow of its own, wherever the map is looked at", () => {
    const glows = [0, 1, 2].map((depth) => {
      const middle = middleOf(depth);
      setWorldOrigin({ col: middle.col + 30, row: middle.row - 40 });
      placeMapRings(MAP_RINGS, lines, RULES);
      const at = worldHexToWorld(middle.col, middle.row);
      expect(MAP_RINGS.on.value).toBe(1);
      expect(lines.visible).toBe(true);
      expect([lines.position.x, lines.position.z]).toEqual([at.x, at.z]);
      expect(MAP_RINGS.centre.value.toArray()).toEqual([at.x, at.z]);
      return MAP_RINGS.glow.value.getHexString();
    });
    expect(new Set(glows).size).toBe(3);
  });

  it("are not drawn in the Deep, nor in a game without expeditions", () => {
    setWorldOrigin(middleOf(0));
    placeMapRings(MAP_RINGS, lines, RULES);
    setWorldOrigin(middleOf(3));
    placeMapRings(MAP_RINGS, lines, RULES);
    expect(MAP_RINGS.on.value).toBe(0);
    expect(lines.visible).toBe(false);
    setWorldOrigin(middleOf(0));
    placeMapRings(MAP_RINGS, lines, RULES);
    placeMapRings(MAP_RINGS, lines, null);
    expect(MAP_RINGS.on.value).toBe(0);
    expect(lines.visible).toBe(false);
  });

  it("run between the last tile of each ring and the first tile past it", () => {
    const middle = worldHexToWorld(0, 0);
    const tileWidth = worldHexToWorld(1, 0).x - middle.x;
    const position = lines.geometry.getAttribute("position");
    const light = lines.geometry.getAttribute("ringLight");
    const crossings = new Set<number>();
    for (let vertex = 0; vertex < position.count; vertex++) {
      const eastOfMiddle = position.getX(vertex) / tileWidth;
      if (light.getX(vertex) === 1 && eastOfMiddle > 0 && Math.abs(position.getZ(vertex)) < tileWidth * 0.4)
        crossings.add(Math.round(eastOfMiddle * 2) / 2);
    }
    expect([...crossings].sort((left, right) => left - right)).toEqual([5.5, 10.5, 15.5]);
  });

  it("are brightest on the line and gone at its edge", () => {
    setWorldOrigin(middleOf(2));
    placeMapRings(MAP_RINGS, lines, RULES);
    const light = lines.geometry.getAttribute("ringLight");
    const colour = lines.geometry.getAttribute("color");
    const opacitiesAt = (lit: number) =>
      new Set(
        Array.from({ length: light.count }, (_, vertex) => vertex)
          .filter((vertex) => light.getX(vertex) === lit)
          .map((vertex) => colour.getW(vertex)),
      );
    expect(opacitiesAt(1)).toEqual(new Set([0.75]));
    expect(opacitiesAt(0)).toEqual(new Set([0]));
  });

  it("are drawn by the program that draws the armies' path marks", () => {
    const marks = new Mesh(
      new BufferGeometry()
        .setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3))
        .setAttribute("color", new Float32BufferAttribute([1, 1, 1, 1], 4)),
      groundMaterial(),
    );
    try {
      const [ofLines, ofMarks] = [lines, marks].map((mesh) => compileWebGLShaders(mesh));
      expect(ofLines.vertexShader).toBe(ofMarks.vertexShader);
      expect(ofLines.fragmentShader).toBe(ofMarks.fragmentShader);
    } finally {
      marks.geometry.dispose();
      marks.material.dispose();
    }
  });

  it("compile with the Dark into the mist's shader", () => {
    const material = new MeshBasicNodeMaterial();
    material.colorNode = mistOfTheDark(vec3(0.5), positionWorld.xz, float(1), float(0));
    try {
      expect(compileWebGLFragmentShader(material)).toContain("round(");
    } finally {
      material.dispose();
    }
  });
});
