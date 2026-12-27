import { AnimationClip, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Texture } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { vi } from "vitest";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { RESTING_CLIP } from "@/three/characters/clip-troops/clip-troop-actor";

export function serveKnight() {
  const paint = new Texture();
  const letGo = vi.fn();
  paint.addEventListener("dispose", letGo);
  const load = vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => {
    const scene = new Group().add(new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ map: paint })));
    return { scene, animations: [new AnimationClip(RESTING_CLIP, 1, [])] } as unknown as GLTF;
  });
  return { paint, letGo, load };
}
