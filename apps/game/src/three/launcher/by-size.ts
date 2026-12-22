import { HUD_QUERIES } from "@/tokens";

import type { PlaceFiles } from "./place";

export const bySize = (phone: PlaceFiles, desktop: PlaceFiles): PlaceFiles => ({
  load: () => (window.matchMedia(HUD_QUERIES.desktop).matches ? desktop : phone).load(),
  build: (building) => (building.screen().phone ? phone : desktop).build(building),
});
