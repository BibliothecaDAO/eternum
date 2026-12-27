import { CylinderGeometry, SphereGeometry } from "three";
import { piece, type RealmKitParts } from "./realm-kit-primitives";

const STANDS_AT = { x: -0.58, z: 0.79 } as const;
const CLOTH_WIDTH = 0.24;
const RAIL_HEIGHT = 0.55;
const WOOD = "#6e472b";
const GOLD = "#e2b04a";
const STONE = "#b8b2a4";

export function plantCastleStandard(keep: RealmKitParts): void {
  const { x, z } = STANDS_AT;
  const railEnd = CLOTH_WIDTH / 2 + 0.025;
  const rail = RAIL_HEIGHT + 0.01;
  const poleHeight = RAIL_HEIGHT + 0.06;
  const behindTheCloth = z - 0.014;
  keep.masonry.push(
    piece(new CylinderGeometry(0.013, 0.013, railEnd * 2, 8).rotateZ(Math.PI / 2), WOOD, x, rail, z),
    piece(new SphereGeometry(0.02, 7, 6), GOLD, x - railEnd, rail, z),
    piece(new SphereGeometry(0.02, 7, 6), GOLD, x + railEnd, rail, z),
    piece(new CylinderGeometry(0.017, 0.023, poleHeight, 7), WOOD, x, poleHeight / 2, behindTheCloth),
    piece(new CylinderGeometry(0.035, 0.05, 0.04, 6), STONE, x, 0.02, behindTheCloth),
    piece(new SphereGeometry(0.024, 7, 6), GOLD, x, RAIL_HEIGHT + 0.072, behindTheCloth),
  );
  keep.anchors.push({ top: [x, RAIL_HEIGHT, z + 0.014], width: CLOTH_WIDTH, facing: 0 });
}
