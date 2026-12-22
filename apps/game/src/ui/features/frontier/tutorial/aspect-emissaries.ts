import type { AspectId } from "@bibliothecadao/types";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";

export const ASPECT_EMISSARY_PORTRAITS = {
  1: "emissary-prowess",
  2: "emissary-luminary",
  3: "emissary-havoc",
  4: "emissary-insight",
} as const satisfies Record<AspectId, IconMeaning>;
