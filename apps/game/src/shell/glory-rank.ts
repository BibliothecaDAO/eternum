import { gloryTierOf } from "@bibliothecadao/types";

import type { Rank } from "@/three/ui/parts/ranked-face";

export const gloryRankOf = (eternalGlory: string | undefined): Rank | undefined =>
  eternalGlory === undefined ? undefined : (gloryTierOf(eternalGlory) ?? "none");
