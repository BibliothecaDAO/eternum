import { BoxGeometry, Float32BufferAttribute, Mesh } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { describe, expect, it } from "vitest";
import { BACKEND_LOOKS } from "../backend-looks";
import { settleGraphics } from "../render-profile";
import { compileWebGLShaders, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";

const NOISE_HASH_START = 0xdeadbeef;

function collectPropertyNames(root: Node | null): string[] {
  const names: string[] = [];
  root?.traverse((node) => {
    const propertyNode = node as Node & { isPropertyNode?: boolean; name?: string | null };
    if (propertyNode.isPropertyNode && propertyNode.name) {
      names.push(propertyNode.name);
    }
  });
  return names;
}

describe("shared procedural masonry node material", () => {
  it("shares one procgenMetalMask property across roughness and metalness without re-reading diffuseColor", () => {
    const material = createProcgenMasonryMaterial();
    const roughnessProps = collectPropertyNames(material.roughnessNode);
    const metalnessProps = collectPropertyNames(material.metalnessNode);
    expect(roughnessProps).toContain("procgenMetalMask");
    expect(metalnessProps).toContain("procgenMetalMask");
    expect(roughnessProps).not.toContain("DiffuseColor");
    expect(metalnessProps).not.toContain("DiffuseColor");

    const box = new BoxGeometry(1, 1, 1);
    const colors = new Float32Array(box.getAttribute("position").count * 3).fill(0.7);
    box.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const compiled = compileWebGLShaders(new Mesh(box, material));
    expect(compiled.fragmentShader.length).toBeGreaterThan(0);
    expect(findFloatArrayIndices(compiled.fragmentShader)).toEqual([]);
    box.dispose();
    material.dispose();
  });

  it("on Low reads its grain from the painted noise, works none out and shades its joints by colour alone", () => {
    const grainOf = (isPhone: boolean) => {
      settleGraphics({
        look: BACKEND_LOOKS["webgl2-fallback"],
        compilesShadersSynchronously: isPhone,
        isPhone,
        memoryGb: isPhone ? 2 : undefined,
      });
      const box = new BoxGeometry(1, 1, 1);
      box.setAttribute(
        "color",
        new Float32BufferAttribute(new Float32Array(box.getAttribute("position").count * 3).fill(0.7), 3),
      );
      const material = createProcgenMasonryMaterial();
      const { fragmentShader } = compileWebGLShaders(new Mesh(box, material));
      return {
        painted: fragmentShader.includes("textureLod"),
        workedOut: fragmentShader.includes(String(NOISE_HASH_START)),
        relief: material.normalNode !== null,
      };
    };
    expect(grainOf(false)).toEqual({ painted: false, workedOut: true, relief: true });
    expect(grainOf(true)).toEqual({ painted: true, workedOut: false, relief: false });
  });
});
