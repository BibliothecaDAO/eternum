import { appLook, kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import { forwardLayers, gameLayers } from "./game-layers";
import { lookNow } from "./look-now";

const partsFor = (look: UiLook) => ({ look, ...kitOf(look) });
const windows = new WeakMap<UiLook, ReturnType<typeof partsFor>>();
export const windowKit = () => {
  const look = forwardLayers.read() === gameLayers ? lookNow() : appLook();
  const known = windows.get(look);
  if (known) return known;
  const parts = partsFor(look);
  windows.set(look, parts);
  return parts;
};
