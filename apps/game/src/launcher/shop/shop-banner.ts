import { words } from "@/ui/design-system/kit/words";

export const shopBanner = (artUrl?: string) =>
  ({ eyebrow: artUrl ? words.shop.title : words.footer.realms, painting: "shop-harbor", artUrl }) as const;
