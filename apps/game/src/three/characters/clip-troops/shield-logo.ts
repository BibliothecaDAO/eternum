import { Mesh, SRGBColorSpace, type Material, type Object3D, type Texture } from "three";
import { createPaintedTexture } from "../../utils/painted-texture";

export const SHIELD_LOGO_NODE = "shield_logo";
const LOGO_PIXELS = 256;
const LOGO_MARGIN = 0.12;

type LogoMaterial = Material & { map: Texture | null };

export interface ShieldLogo {
  show(artwork: CanvasImageSource | null): void;
  dispose(): void;
}

export function removeShieldLogo(troop: Object3D): void {
  troop.getObjectByName(SHIELD_LOGO_NODE)?.removeFromParent();
}

export function findShieldLogo(troop: Object3D): ShieldLogo | null {
  const plate = troop.getObjectByName(SHIELD_LOGO_NODE);
  if (!(plate instanceof Mesh)) return null;

  const { texture, context } = createPaintedTexture(LOGO_PIXELS, LOGO_PIXELS, "Shield logo");
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  const material = (plate.material as LogoMaterial).clone();
  dressAsDecal(material, texture);
  plate.material = material;

  return {
    show(artwork) {
      plate.visible = artwork !== null;
      if (!artwork) return;
      paintContained(context, artwork);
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
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
}

function paintContained(context: CanvasRenderingContext2D, artwork: CanvasImageSource): void {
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
