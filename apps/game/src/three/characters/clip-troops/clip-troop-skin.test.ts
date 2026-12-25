import { ASPECT_KNIGHT_SKINS } from "@bibliothecadao/types";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Texture } from "three";
import type MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { expect, it, vi } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { createTripoModelMaterial, lightTroopMaterialForMap } from "../../materials/tripo-model-material";
import type { ClipTroopTemplate } from "./clip-troop-actor";
import { dressTroopInSkin } from "./clip-troop-skin";

const SKIN = ASPECT_KNIGHT_SKINS[4];
const partsOf = (scene: Object3D) =>
  Object.entries(SKIN.meshes).map(([surface, name]) => ({
    surface,
    mesh: scene.getObjectByName(name) as Mesh<BoxGeometry, MeshStandardNodeMaterial>,
  }));

function plainKnight(): ClipTroopTemplate {
  const scene = new Group();
  Object.values(SKIN.meshes).forEach((name) => {
    const map = new Texture();
    map.flipY = false;
    map.channel = 1;
    const source = new MeshStandardMaterial({ map, roughnessMap: new Texture(), normalMap: new Texture() });
    source.userData.ownershipCloth = true;
    const mesh = new Mesh(new BoxGeometry(), createTripoModelMaterial(source));
    mesh.name = name;
    scene.add(mesh);
  });
  const plate = new Mesh();
  plate.name = "shield_logo";
  scene.add(plate);
  return { scene, clips: [], model: { file: "knight.glb", worldScale: 1, contactShadowWidth: 1 }, dispose: () => {} };
}

it("a skin repaints every part on the troop's own mesh, and leaves the owner's colour to the hood", async () => {
  const troop = plainKnight();
  const paints = new Map<string, Texture>();
  const dressed = await dressTroopInSkin(troop, SKIN, async (file) => {
    paints.set(file, new Texture());
    return paints.get(file)!;
  });

  const plain = partsOf(troop.scene);
  const programs = nonEmpty(partsOf(dressed.scene)).map(({ surface, mesh }, index) => {
    const before = plain[index]!.mesh;
    expect(mesh.geometry).toBe(before.geometry);
    expect(mesh.material.roughnessMap).toBe(before.material.roughnessMap);
    expect(mesh.material.normalMap).toBe(before.material.normalMap);
    expect(mesh.material.map).toBe(paints.get(SKIN.textures[surface as keyof typeof SKIN.textures]));
    expect(mesh.material.map).toMatchObject({ flipY: false, channel: 1, colorSpace: SRGBColorSpace });
    return [surface, mesh.material.customProgramCacheKey() === before.material.customProgramCacheKey()];
  });
  expect(programs).toEqual(Object.keys(SKIN.meshes).map((surface) => [surface, surface === SKIN.dyed]));
  expect(dressed.paint).toBe(SKIN.paint);
  expect(dressed.scene.getObjectByName("shield_logo")).toBeUndefined();
  expect(troop.scene.getObjectByName("shield_logo")).toBeDefined();
});

it("a troop lit for the map keeps that light under a skin, with a program apart from the same troop's in a place", async () => {
  const [inAPlace, onTheMap] = [plainKnight(), plainKnight()];
  nonEmpty(partsOf(onTheMap.scene)).forEach(({ mesh }) => (mesh.material = lightTroopMaterialForMap(mesh.material)));
  const programsOf = async (troop: ClipTroopTemplate) =>
    partsOf((await dressTroopInSkin(troop, SKIN, async () => new Texture())).scene).map(({ mesh }) =>
      mesh.material.customProgramCacheKey(),
    );

  const [plain, lit] = [await programsOf(inAPlace), await programsOf(onTheMap)];
  expect(plain).toHaveLength(Object.keys(SKIN.meshes).length);
  expect(new Set([...plain, ...lit]).size).toBe(new Set(plain).size + new Set(lit).size);
});

it("a skin put away frees its own paint and nothing of the troop's", async () => {
  const troop = plainKnight();
  const freed: string[] = [];
  const listen = (name: string, resource: { addEventListener(type: "dispose", listener: () => void): void }) =>
    resource.addEventListener("dispose", () => freed.push(name));
  nonEmpty(partsOf(troop.scene)).forEach(({ mesh }) => {
    listen("troop geometry", mesh.geometry);
    listen("troop material", mesh.material);
    listen("troop texture", mesh.material.map!);
  });
  const dressed = await dressTroopInSkin(troop, SKIN, async (file) => {
    const paint = new Texture();
    listen(file, paint);
    return paint;
  });
  dressed.dispose();
  expect(freed.toSorted()).toEqual(Object.values(SKIN.textures).toSorted());
});

it("a skin that names a part the troop does not have is refused by name", async () => {
  const troop = plainKnight();
  troop.scene.getObjectByName(SKIN.meshes.sword)!.name = "stick";
  await expect(
    dressTroopInSkin(
      troop,
      SKIN,
      vi.fn(async () => new Texture()),
    ),
  ).rejects.toThrow(SKIN.meshes.sword);
});
