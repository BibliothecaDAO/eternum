import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Object3D } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { type FlagAnchor, requireFlagAnchors } from "./flag-anchors";
import { REALM_BANNER_TILE } from "./settlement-appearance";

const BANNER_ASPECT = REALM_BANNER_TILE.height / REALM_BANNER_TILE.width;
const CLOTH_SEGMENTS_Y = 4;
const CLOTH_SEGMENTS_X = 2;

export function withFlagCloth(gltf: GLTF): GLTF {
  const scene = gltf.scene;
  if (scene.userData.flagClothAttached) return gltf;
  scene.userData.flagClothAttached = true;
  const anchors = readFlagAnchors(scene);
  if (anchors.length > 0) scene.add(bannersAt(anchors));
  return gltf;
}

function readFlagAnchors(scene: Object3D): FlagAnchor[] {
  const anchors: FlagAnchor[] = [];
  scene.traverse((node) => {
    if (node.userData.flagAnchors !== undefined)
      anchors.push(...requireFlagAnchors(node.userData.flagAnchors, `${node.name || "a realm model"}'s flag anchors`));
  });
  return anchors;
}

function bannersAt(anchors: readonly FlagAnchor[]): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = CLOTH_SEGMENTS_X + 1;

  for (const { top, width, facing } of anchors) {
    const angle = (facing * Math.PI) / 180;
    const acrossX = Math.cos(angle);
    const acrossZ = -Math.sin(angle);
    const normalX = Math.sin(angle);
    const normalZ = Math.cos(angle);
    const height = width * BANNER_ASPECT;
    const first = positions.length / 3;

    for (let row = 0; row <= CLOTH_SEGMENTS_Y; row++) {
      const v = row / CLOTH_SEGMENTS_Y;
      const taper = 1 - v * 0.06;
      for (let col = 0; col <= CLOTH_SEGMENTS_X; col++) {
        const u = col / CLOTH_SEGMENTS_X;
        const side = u * 2 - 1;
        const edgeNotch = row === CLOTH_SEGMENTS_Y && Math.abs(side) > 0.5 ? height * 0.09 : 0;
        const y = top[1] - v * height + edgeNotch;
        positions.push(top[0] + (acrossX * side * width * taper) / 2, y, top[2] + (acrossZ * side * width * taper) / 2);
        normals.push(normalX, 0, normalZ);
        uvs.push(u, v);
      }
    }

    for (let row = 0; row < CLOTH_SEGMENTS_Y; row++) {
      for (let col = 0; col < CLOTH_SEGMENTS_X; col++) {
        const tl = first + row * cols + col;
        const tr = tl + 1;
        const bl = tl + cols;
        const br = bl + 1;
        indices.push(tl, bl, tr, tr, bl, br);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const cloth = new Mesh(geometry, new MeshStandardMaterial({ color: "#ffffff", roughness: 0.85, side: DoubleSide }));
  cloth.name = "Realm banner cloth";
  cloth.userData.orderCloth = "banner";
  return cloth;
}
