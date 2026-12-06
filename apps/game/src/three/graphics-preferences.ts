export const GRAPHICS_QUALITIES = ["low", "balanced", "high"] as const;
export type GraphicsQuality = (typeof GRAPHICS_QUALITIES)[number];

export interface GraphicsPreferences {
  quality: GraphicsQuality;
  shadows: boolean;
}

export interface GraphicsDevice {
  drawsWithWebGpu: boolean;
  compilesShadersSynchronously: boolean;
  isPhone: boolean;
}

const STORAGE_KEY = "eternum-graphics";

export const compilesSlowlyOnAPhone = (device: GraphicsDevice): boolean =>
  device.compilesShadersSynchronously && device.isPhone;

const defaultQualityOn = (device: GraphicsDevice): GraphicsQuality => (device.drawsWithWebGpu ? "high" : "balanced");

const isGraphicsQuality = (value: unknown): value is GraphicsQuality =>
  GRAPHICS_QUALITIES.some((quality) => quality === value);

export function readGraphicsPreferences(
  storage: Pick<Storage, "getItem"> | null,
  device: GraphicsDevice,
): GraphicsPreferences {
  try {
    const stored = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    return {
      quality: isGraphicsQuality(stored?.quality) ? stored.quality : defaultQualityOn(device),
      shadows: stored?.shadows !== false,
    };
  } catch {
    return { quality: defaultQualityOn(device), shadows: true };
  }
}

export function writeGraphicsPreferences(storage: Pick<Storage, "setItem">, preferences: GraphicsPreferences): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(preferences));
}
