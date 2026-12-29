import { surfaceKindOn, type BiomeClimateConfig } from "@bibliothecadao/eternum/biome";
import type { LayerPlace } from "@bibliothecadao/types";

const duration = {
  rain: 120,
  snow: 120,
  shade: 120,
  dust: 90,
  veil: 90,
  hollow: 60,
  deep: 120,
} satisfies Record<LayerPlace | "rain" | "snow" | "shade" | "dust", number>;

export type WeatherPlace = {
  event: keyof typeof duration;
  unbounded?: boolean;
  day: number;
  col: number;
  row: number;
  x: number;
  z: number;
};

export function frontAt(place: WeatherPlace, seconds: number) {
  const { event, day, col, row } = place;
  const period = duration[event] + 300;
  const seed = day * 17 + col * 11 + row * 3;
  const elapsed = (((seconds + (seed % period)) % period) + period) % period;
  const progress = Math.min(1, elapsed / duration[event]);
  const strength = progress === 1 ? 0 : Math.sin(progress * Math.PI) ** 2;
  return { elapsed, progress, strength };
}

export function surfaceWeather(
  day: BiomeClimateConfig["day"],
  gameId: number,
  at: { x: number; z: number },
): WeatherPlace {
  if (!day) return { event: "rain", day: 0, col: gameId, row: 0, unbounded: true, ...at };
  const event = (["snow", "dust", "shade", "rain"] as const)[surfaceKindOn(day.number)]!;
  return { event, day: day.number, ...day.centre, ...at };
}
