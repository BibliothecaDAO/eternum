import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";

import { lightFire } from "./dressing";

const PLANK_DARK = new MeshStandardMaterial({ color: "#5c3d25", roughness: 0.9, flatShading: true });
const BRASS = new MeshStandardMaterial({ color: "#e0a63c", roughness: 0.35, metalness: 0.8 });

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
