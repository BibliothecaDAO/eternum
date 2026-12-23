import { icon, listRow } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import type { OfferItem } from "@/ui/features/frontier/value/shop-items";

const ROW_ICON = 28;

export const rewardRows = (rewards: readonly OfferItem[]): UiBox[] =>
  rewards.map(({ label, icon: meaning, figure }) =>
    listRow({ key: label, lead: [icon(iconUrl(meaning), ROW_ICON)], title: figure, detail: label, wraps: true }),
  );
