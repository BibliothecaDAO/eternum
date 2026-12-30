import { HUD_QUERIES } from "@/tokens";

import type { Place, PlaceFiles } from "./place";

export const bySize = <Built extends Place>(
  phone: PlaceFiles<Built>,
  desktop: PlaceFiles<Built>,
): PlaceFiles<Built> => ({
  load: () => (window.matchMedia(HUD_QUERIES.desktop).matches ? desktop : phone).load(),
  forget: () => [phone, desktop].forEach((files) => files.forget()),
  build: (building) => (building.screen().phone ? phone : desktop).build(building),
});
