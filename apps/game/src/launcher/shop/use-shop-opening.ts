import { FRONTIER_SEASON } from "../../../../../config/source/frontier/season";
import { IS_DEV_ENVIRONMENT } from "@/shell/frame/environment";
import { SEASON_SPENDS_FRAGMENTS, seasonOpening } from "@/shell/season";
import { useSeasonCalendar } from "@/shell/season-calendar";
import { useWallClockSeconds } from "@/shell/use-now";
import { words } from "@/ui/design-system/kit/words";

export interface ShopOpening {
  isPending: boolean;
  closedLine: string | null;
  unread: { error: unknown; retry: () => void } | null;
}

const OPEN: ShopOpening = { isPending: false, closedLine: null, unread: null };

export const useShopOpening = (): ShopOpening => {
  const calendar = useSeasonCalendar();
  const now = useWallClockSeconds();
  if (!SEASON_SPENDS_FRAGMENTS) return { ...OPEN, closedLine: words.fragmentsPage.closedLine };
  if (IS_DEV_ENVIRONMENT) return OPEN;
  if (!calendar.data)
    return {
      ...OPEN,
      isPending: calendar.isPending,
      unread: calendar.isError ? { error: calendar.error, retry: () => void calendar.refetch() } : null,
    };
  const phases = calendar.data.phases.filter(({ phase, season }) => phase === "frontier" && season === FRONTIER_SEASON);
  if (!phases.length) return { ...OPEN, closedLine: words.shop.beforeRegistration };
  const opening = seasonOpening(phases, now);
  return opening ? { ...OPEN, closedLine: words.shop.opensOn(opening.startsAt) } : OPEN;
};
