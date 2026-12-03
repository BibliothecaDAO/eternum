import { aspects } from "@bibliothecadao/types";
import { Mesh, type Object3D } from "three";
import { describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { createDeepGateKit } from "./structures/deep-gate-kit";
import { createGroundLight } from "./structures/procgen-ground-light";
import { compileWebGLShaders } from "./test-utils/compile-webgl-shader";

const portalOf = (root: Object3D): Mesh => {
  let portal: Mesh | null = null;
  root.traverse((child) => {
    if (child instanceof Mesh && child.name.startsWith("deep-gate-portal")) portal = child;
  });
  if (!portal) throw new Error("the gate has no portal");
  return portal;
};

const programOf = (mesh: Mesh): string => {
  const { vertexShader, fragmentShader } = compileWebGLShaders(mesh);
  return `${vertexShader}\n${fragmentShader}`;
};

describe("materials that differ only by their look", () => {
  it("compile every Aspect's gate portal to one program, its size and place held in uniforms", () => {
    const programs = nonEmpty(aspects).map(({ id }) => programOf(portalOf(createDeepGateKit(id).scene)));

    expect(new Set(programs).size).toBe(1);
  });

  it("compile ground lights of any colour to one program", () => {
    const programs = nonEmpty(["#f2a65a", "#5ad0f2", "#b46cf0"]).map((colour) =>
      programOf(createGroundLight(colour, 1.2)),
    );

    expect(new Set(programs).size).toBe(1);
  });
});
