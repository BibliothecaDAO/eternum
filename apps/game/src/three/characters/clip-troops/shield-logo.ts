import { CanvasTexture, Mesh, SRGBColorSpace, type Material, type Object3D, type Texture } from "three";

/** The node a troop file carries its shield's logo on: a square laid just in front of the shield face. */
const SHIELD_LOGO_NODE = "shield_logo";
const LOGO_PIXELS = 256;
/** The share of the square left empty around the artwork. */
const LOGO_MARGIN = 0.12;

type LogoMaterial = Material & { map: Texture | null };

export interface ShieldLogo {
  /** Draws this artwork on the shield, or leaves the shield bare when there is none. */
  show(artwork: CanvasImageSource | null): void;
  dispose(): void;
}

/** The logo of the shield this troop carries, or null when the troop carries no shield logo. */
export function findShieldLogo(troop: Object3D): ShieldLogo | null {
  const plate = troop.getObjectByName(SHIELD_LOGO_NODE);
  if (!(plate instanceof Mesh)) return null;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = LOGO_PIXELS;
  const texture = new CanvasTexture(canvas);
  // A glTF mesh reads its texture top row first.
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  // The file's material is shared by every copy of the troop: each shield owns its own.
  const material = (plate.material as LogoMaterial).clone();
  dressAsDecal(material, texture);
  plate.material = material;

  return {
    show(artwork) {
      plate.visible = artwork !== null;
      if (!artwork) return;
      paintContained(canvas, artwork);
      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
      material.dispose();
    },
  };
}

function dressAsDecal(material: LogoMaterial, texture: Texture): void {
  material.map = texture;
  material.transparent = true;
  material.alphaTest = 0.01;
  material.depthWrite = false;
  // Pulled toward the camera so the logo does not flicker against the shield face behind it.
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
}

function paintContained(canvas: HTMLCanvasElement, artwork: CanvasImageSource): void {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Shield logo canvas is unavailable");
  const { width, height } = artwork as { width: number; height: number };
  const scale = (LOGO_PIXELS * (1 - 2 * LOGO_MARGIN)) / Math.max(width, height);
  context.clearRect(0, 0, LOGO_PIXELS, LOGO_PIXELS);
  context.drawImage(
    artwork,
    (LOGO_PIXELS - width * scale) / 2,
    (LOGO_PIXELS - height * scale) / 2,
    width * scale,
    height * scale,
  );
}
