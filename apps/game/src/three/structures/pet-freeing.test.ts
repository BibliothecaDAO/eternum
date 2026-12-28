import { Mesh, Scene, Vector3 } from "three";
import { expect, it } from "vitest";
import { PetFreeing } from "./pet-freeing";

it.each([false, true])(
  "reveals the pet on its hex, runs home only with motion and clears the scene (reduced %s)",
  (reduced) => {
    const scene = new Scene();
    const at = new Vector3(3, 0, 5);
    const freeing = new PetFreeing(
      { kind: 1, id: 7n, looks: 0x80808080n },
      at,
      new Vector3(-2, 0, 5),
      undefined,
      reduced,
    );
    scene.add(freeing.root);
    const pet = freeing.root.children[0] as Mesh;
    expect(freeing.root.position.toArray()).toEqual([3, 0.1, 5]);
    expect(freeing.root.children).toHaveLength(reduced ? 1 : 2);
    expect(freeing.step(0.16)).toBe(true);
    expect(pet.position.y).toBe(reduced ? 0 : 0.45);
    expect(pet.scale.x).toBe(reduced ? 0.65 : 0.325);
    expect(freeing.step(0.74)).toBe(true);
    expect(pet.position.x).toBeCloseTo(reduced ? 0 : -0.675);
    expect(freeing.step(0.31)).toBe(false);
    freeing.dispose();
    expect(scene.children).toEqual([]);
  },
);
