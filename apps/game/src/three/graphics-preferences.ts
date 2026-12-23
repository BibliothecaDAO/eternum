import type { BackendLook } from "./backend-looks";

export const GRAPHICS_QUALITIES = ["low", "balanced", "high"] as const;
export type GraphicsQuality = (typeof GRAPHICS_QUALITIES)[number];

export interface GraphicsPreferences {
  quality: GraphicsQuality;
  shadows: boolean;
}

export interface GraphicsDevice {
  look: BackendLook;
  compilesShadersSynchronously: boolean;
  isPhone: boolean;
}

const STORAGE_KEY = "eternum-graphics";

export const compilesSlowlyOnAPhone = (device: GraphicsDevice): boolean =>
  device.compilesShadersSynchronously && device.isPhone;

const isGraphicsQuality = (value: unknown): value is GraphicsQuality =>
  GRAPHICS_QUALITIES.some((quality) => quality === value);

export function readGraphicsPreferences(
  storage: Pick<Storage, "getItem"> | null,
  device: GraphicsDevice,
): GraphicsPreferences {
  try {
    const stored = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    return {
      quality: isGraphicsQuality(stored?.quality) ? stored.quality : device.look.startingQuality,
      shadows: stored?.shadows !== false,
    };
  } catch {
    return { quality: device.look.startingQuality, shadows: true };
  }
}

export const hasGraphicsQuality = (storage: Pick<Storage, "getItem">): boolean => {
  try {
    return isGraphicsQuality(JSON.parse(storage.getItem(STORAGE_KEY) ?? "null")?.quality);
  } catch {
    return false;
  }
};

export function writeGraphicsPreferences(storage: Pick<Storage, "setItem">, preferences: GraphicsPreferences): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(preferences));
}
