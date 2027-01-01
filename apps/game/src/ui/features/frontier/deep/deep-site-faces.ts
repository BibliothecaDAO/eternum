import { DEEP_SITE_MEANINGS } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { deepSiteFamily, type DeepSiteView, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import type { DeepSiteFamily } from "@bibliothecadao/types";

export type DeepPay = keyof typeof words.deep.kinds;

export const DEEP_SITE_FACES = {
  foundation: {
    icon: DEEP_SITE_MEANINGS.foundation,
    get purpose() {
      return words.deep.purpose.foundation;
    },
  },
  core: {
    icon: DEEP_SITE_MEANINGS.core,
    get purpose() {
      return words.deep.purpose.core;
    },
  },
  mine: {
    icon: DEEP_SITE_MEANINGS.mine,
    get purpose() {
      return words.deep.purpose.mine;
    },
  },
  altar: {
    icon: DEEP_SITE_MEANINGS.altar,
    get purpose() {
      return words.deep.purpose.altar;
    },
  },
} as const satisfies Record<DeepSiteFamily, { icon: IconMeaning; purpose: string }>;

export function readDeepSitePays(
  store: Pick<NativeFactStore, "get" | "absenceKnown">,
  game_id: number,
  kind: number,
): DeepPay[] | null {
  const race = store.get("RaceGoal", { game_id });
  if (!race && !store.absenceKnown("RaceGoal", { game_id }).known) return null;
  const boons = store.get("BoonRules", { game_id });
  if (!boons && !store.absenceKnown("BoonRules", { game_id }).known) return null;
  const family = deepSiteFamily(kind);
  const pays: (DeepPay | false)[] = [
    Boolean(race) && family === "foundation" && "height",
    Boolean(race) && family === "altar" && "personal",
    family === "core" && "essence",
    family === "mine" && "labor",
    Boolean(boons) && family === "altar" && "bar",
  ];
  return pays.filter((pay): pay is DeepPay => pay !== false);
}

export function deepSitePlatePay(
  store: Pick<NativeFactStore, "get" | "absenceKnown">,
  game_id: number,
  site: Pick<DeepSiteView, "kind" | "progressPerTick">,
): string | undefined {
  const pays = readDeepSitePays(store, game_id, site.kind);
  if (!pays) return undefined;
  if (pays.includes("height")) return words.deep.foundationPlate(site.progressPerTick);
  if (pays.includes("essence")) return words.deep.purpose.core;
  if (pays.includes("labor")) return words.deep.purpose.mine;
  if (pays.includes("bar")) return words.deep.altarPlate;
  return undefined;
}
