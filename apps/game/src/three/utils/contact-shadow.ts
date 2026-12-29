import { MeshBasicNodeMaterial } from "three/webgpu";
import { materialOpacity, instanceColor, texture as sample, mix, vec4, vec3 } from "three/tsl";
import { DataTexture, LinearFilter, PlaneGeometry, MathUtils } from "three";

interface ContactShadowResources {
  geometry: PlaneGeometry;
  material: MeshBasicNodeMaterial;
}

let cachedResources: ContactShadowResources | null = null;

function createContactShadowTexture(size: number): DataTexture {
  // A CPU mask avoids WebGPU's first canvas-copy pipeline stall during game entry.
  const pixels = new Uint8Array(size * size * 4);
  const radius = size / 2;
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const distance = Math.hypot(col + 0.5 - radius, row + 0.5 - radius) / radius;
      const alpha = 1 - MathUtils.smoothstep(distance, 0.2, 1);
      const offset = (row * size + col) * 4;
      const along = 1 - (row + 0.5) / size;
      const across = (col + 0.5 - radius) / radius;
      const edge = Math.hypot(across, Math.max(0, 0.27 - along, along - 0.64) * 3.2);
      const penumbra = MathUtils.smoothstep(along, 0.55, 1);
      pixels[offset] = Math.round(255 * (1 - MathUtils.smoothstep(edge, 0.8 - 0.65 * penumbra, 1)) * (1 - penumbra));
      pixels[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new DataTexture(pixels, size, size);
  texture.name = "contact-shadow";
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function getContactShadowResources(): ContactShadowResources {
  if (cachedResources) {
    return cachedResources;
  }

  const texture = createContactShadowTexture(128);
  const geometry = new PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);

  const material = new MeshBasicNodeMaterial({
    map: texture,
    color: 0x000000,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    toneMapped: false,
  });

  const masks = sample(texture);
  const projected = instanceColor.g;
  material.colorNode = vec4(vec3(0.005, 0.025, 0.08).mul(projected), mix(masks.a, masks.r, projected));
  material.opacityNode = materialOpacity.mul(instanceColor.r).mul(projected.mul(0.55).add(1)).min(1);

  // Reduce z-fighting with the terrain without relying purely on y-offset.
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -1;

  cachedResources = { geometry, material };
  return cachedResources;
}

export function disposeContactShadowResources(): void {
  if (!cachedResources) {
    return;
  }

  cachedResources.geometry.dispose();
  cachedResources.material.map?.dispose();
  cachedResources.material.dispose();
  cachedResources = null;
}
