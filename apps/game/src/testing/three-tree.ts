import type { Object3D } from "three";

export function collectObjectTypes(root: Object3D): string[] {
  const types: string[] = [];
  root.traverse((node) => {
    types.push(node.type);
  });
  return types;
}
