import { Mesh, type Group } from "three";

import { gltfLoader } from "../utils/gltf-loader";
import { buildProceduralTerrainPropCatalog } from "./flora-kit";
import {
  PROCEDURAL_FLORA_IDS,
  SHIPPED_FLORA_IDS,
  SHIPPED_FLORA_SPECIES,
  TERRAIN_PROP_ARCHETYPE_IDS,
  type ShippedFloraId,
} from "./terrain-prop-catalog";

export interface TerrainPropCatalog {
  scene: Group;
}

let catalogPromise: Promise<TerrainPropCatalog> | null = null;

export function loadTerrainPropCatalog(): Promise<TerrainPropCatalog> {
  if (catalogPromise) return catalogPromise;

  catalogPromise = loadHybridTerrainPropCatalog().then((catalog) => {
    requireCompleteTerrainPropCatalog(catalog);
    return catalog;
  });
  catalogPromise.catch(() => {
    catalogPromise = null;
  });
  return catalogPromise;
}

export function requireCompleteTerrainPropCatalog(catalog: TerrainPropCatalog): void {
  const missing = TERRAIN_PROP_ARCHETYPE_IDS.filter((archetype) => !catalog.scene.getObjectByName(archetype));
  if (missing.length > 0) {
    throw new Error(`Terrain prop catalog is missing required meshes: ${missing.join(", ")}`);
  }
}

async function loadHybridTerrainPropCatalog(): Promise<TerrainPropCatalog> {
  const { scene } = buildProceduralTerrainPropCatalog(PROCEDURAL_FLORA_IDS);
  const shipped = await Promise.all(SHIPPED_FLORA_IDS.map(async (id) => [id, await loadShippedFloraMesh(id)] as const));
  for (const [id, mesh] of shipped) {
    mesh.name = id;
    scene.add(mesh);
  }
  return { scene };
}

async function loadShippedFloraMesh(id: ShippedFloraId): Promise<Mesh> {
  const spec = SHIPPED_FLORA_SPECIES[id];
  const { scene } = await gltfLoader.loadAsync(spec.path);
  const variant = scene.getObjectByName(`${id}-a`);
  if (!(variant instanceof Mesh)) {
    throw new Error(`Shipped terrain flora ${spec.path} is missing mesh ${id}-a`);
  }
  return variant;
}
