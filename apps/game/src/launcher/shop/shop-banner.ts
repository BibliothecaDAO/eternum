import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

export const shopBanner = (artUrl?: string) =>
  ({
    eyebrow: artUrl ? words.shop.title : words.footer.realms,
    painting: "shop-harbor",
    artUrl: artUrl ?? iconUrl("shop", 128),
  }) as const;
