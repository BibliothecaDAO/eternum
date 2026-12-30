import { BoxGeometry, BufferAttribute, Group, Mesh, MeshBasicMaterial, Texture } from "three";

import { LOW_FLORA_SHAPES, SHIPPED_FLORA_IDS, TERRAIN_PROP_ARCHETYPE_IDS } from "../terrain-prop-catalog";

export const createTerrainPropCatalogFixture = (): Group =>
  standPlants("terrain-prop-catalog-fixture", TERRAIN_PROP_ARCHETYPE_IDS, new MeshBasicMaterial());

export const createLowFloraFixture = (): Group =>
  standPlants(
    "low-flora-fixture",
    SHIPPED_FLORA_IDS.flatMap((id) => LOW_FLORA_SHAPES.map((shape) => `${id}-a-${shape}`)),
    new MeshBasicMaterial({ map: new Texture() }),
  );

function standPlants(sceneName: string, names: readonly string[], material: MeshBasicMaterial): Group {
  const scene = new Group();
  scene.name = sceneName;
  for (const name of names) {
    const geometry = new BoxGeometry(1, 1, 1);
    const vertices = geometry.getAttribute("position").count;
    geometry.setAttribute("_wind_weight", new BufferAttribute(new Float32Array(vertices).fill(1), 1));
    geometry.setAttribute("_wind_bend", new BufferAttribute(new Float32Array(vertices).fill(0.5), 1));
    geometry.setAttribute("_glow", new BufferAttribute(new Float32Array(vertices), 1));
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    scene.add(mesh);
  }
  return scene;
}
