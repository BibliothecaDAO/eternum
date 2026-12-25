import { BufferGeometry, Float32BufferAttribute } from "three";

const SPOKES = 36;
const CROWN = { share: 0.82, height: 0.018 } as const;
const RIM_HEIGHT = 0.004;

export function troddenEdge(angle: number, reach: number, gateReach: number): number {
  const wear = 1 + Math.sin(angle * 3 + 0.7) * 0.03 + Math.sin(angle * 7 + 2.1) * 0.025 + Math.sin(angle * 13) * 0.018;
  return reach * wear + gateReach * Math.max(0, Math.cos(angle)) ** 8;
}

export function troddenGround(reach: number, gateReach = 0): BufferGeometry {
  const positions = [0, CROWN.height, 0];
  const indices: number[] = [];
  for (let spoke = 0; spoke < SPOKES; spoke++) {
    const angle = (spoke / SPOKES) * Math.PI * 2;
    const edge = troddenEdge(angle, reach, gateReach);
    for (const [share, height] of [
      [CROWN.share, CROWN.height],
      [1, RIM_HEIGHT],
    ]) {
      positions.push(Math.sin(angle) * edge * share!, height!, Math.cos(angle) * edge * share!);
    }
    const crown = 1 + spoke * 2;
    const nextCrown = 1 + ((spoke + 1) % SPOKES) * 2;
    indices.push(0, crown, nextCrown, crown, crown + 1, nextCrown + 1, crown, nextCrown + 1, nextCrown);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
