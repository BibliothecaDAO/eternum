import { type BufferGeometry, ConeGeometry, Quaternion, Vector3 } from "three";
import { wornStoneBlock } from "./procgen-finish";

export const DEEP_TRIM_GOLD = "#d9a640";

export function stoneBeam(from: Vector3, to: Vector3, width: number): BufferGeometry {
  const direction = to.clone().sub(from);
  const block = wornStoneBlock(width, direction.length(), width);
  block.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()));
  const middle = from.clone().add(to).multiplyScalar(0.5);
  return block.translate(middle.x, middle.y, middle.z);
}

export function bentHorn(radius: number, height: number, lean: number, sides: number): BufferGeometry {
  const horn = new ConeGeometry(radius, height, sides, sides + 1).translate(0, height / 2, 0);
  const position = horn.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    const rise = position.getY(vertex) / height;
    position.setX(vertex, position.getX(vertex) + lean * rise * rise);
  }
  horn.computeVertexNormals();
  return horn;
}
