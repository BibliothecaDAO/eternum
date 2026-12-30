import { image, stack } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";

export const realmPicture = (map: string | null, size = 40) =>
  stack([image(iconUrl("realm"), size), map && image(map, size, { radius: 4 })], { width: size, height: size });
