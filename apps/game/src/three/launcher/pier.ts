import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";

import { lightFire } from "./dressing";

const PLANK = new MeshStandardMaterial({ color: "#7a5433", roughness: 0.85, flatShading: true });
const PLANK_DARK = new MeshStandardMaterial({ color: "#5c3d25", roughness: 0.9, flatShading: true });
const BRASS = new MeshStandardMaterial({ color: "#e0a63c", roughness: 0.35, metalness: 0.8 });

export function buildPier(long: number, wide: number) {
  const pier = new Group();
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    pier.add(mesh);
    return mesh;
  };
  const boards = Math.round(long / 0.3);
  for (let board = 0; board < boards; board++) {
    const jag = Math.sin(board * 12.9) * 0.5;
    const plank = add(
      new Mesh(new BoxGeometry(wide + jag * 0.16, 0.07, 0.27), board % 3 === 1 ? PLANK_DARK : PLANK),
      jag * 0.04,
      0.42 + jag * 0.012,
      -board * 0.3,
    );
    plank.rotation.y = jag * 0.03;
  }
  for (let post = 0; post <= long; post += 2.1)
    for (const side of [-1, 1]) {
      const tall = 1.15 + Math.sin(post * 7 + side) * 0.12;
      add(
        new Mesh(new CylinderGeometry(0.09, 0.11, tall, 7), PLANK_DARK),
        side * (wide / 2 + 0.02),
        tall / 2 - 0.28,
        -post,
      );
      add(new Mesh(new CylinderGeometry(0.11, 0.11, 0.05, 7), PLANK), side * (wide / 2 + 0.02), tall - 0.27, -post);
    }
  return pier;
}

export function hangLantern(size: number) {
  const lantern = new Group();
  const post = new Mesh(new CylinderGeometry(0.04, 0.055, 1.7, 7), PLANK_DARK);
  post.position.y = 0.85;
  const arm = new Mesh(new BoxGeometry(0.46, 0.05, 0.05), PLANK_DARK);
  arm.position.set(0.2, 1.62, 0);
  const roof = new Mesh(new CylinderGeometry(0.03, 0.15, 0.1, 6), BRASS);
  roof.position.set(0.38, 1.5, 0);
  const foot = new Mesh(new CylinderGeometry(0.11, 0.11, 0.03, 6), BRASS);
  foot.position.set(0.38, 1.22, 0);
  const flame = lightFire(0.2, { deep: "#ff8a24", bright: "#ffe9ad" });
  flame.position.set(0.38, 1.24, 0);
  lantern.add(post, arm, roof, foot, flame);
  for (const part of [post, arm, roof, foot]) part.castShadow = true;
  lantern.scale.setScalar(size);
  return lantern;
}
