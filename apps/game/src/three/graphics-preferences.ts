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
  memoryGb?: number;
}

const STORAGE_KEY = "eternum-graphics";

export const compilesSlowlyOnAPhone = (device: GraphicsDevice): boolean =>
  device.compilesShadersSynchronously && device.isPhone;

const LITTLE_MEMORY_GB = 4;

const holdsLittle = ({ isPhone, memoryGb }: GraphicsDevice): boolean =>
  isPhone && memoryGb !== undefined && memoryGb <= LITTLE_MEMORY_GB;

const startingQualityOf = (device: GraphicsDevice): GraphicsQuality =>
  holdsLittle(device) ? "low" : device.look.startingQuality;

const isGraphicsQuality = (value: unknown): value is GraphicsQuality =>
  GRAPHICS_QUALITIES.some((quality) => quality === value);

export function readGraphicsPreferences(
  storage: Pick<Storage, "getItem"> | null,
  device: GraphicsDevice,
): GraphicsPreferences {
  try {
    const stored = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    return {
      quality: isGraphicsQuality(stored?.quality) ? stored.quality : startingQualityOf(device),
      shadows: stored?.shadows !== false,
    };
  } catch {
    return { quality: startingQualityOf(device), shadows: true };
  }
}

export function writeGraphicsPreferences(storage: Pick<Storage, "setItem">, preferences: GraphicsPreferences): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(preferences));
}
