import { placePicture } from "@/three/ui/ui-kit";
import { formatOrdinal } from "@bibliothecadao/types";
import { vi } from "vitest";

import type { PlaceDoors } from "@/launcher/place-frame";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const doorTo = (place: "skins" | "season" | "shop" | "chat" | "about" | "settings", word: string) => ({
  iconUrl: placePicture(place),
  word,
  href: `/${place}`,
});
export const WAYS = {
  get doors() {
    return {
      skins: doorTo("skins", words.placeBar.skins),
      season: doorTo("season", words.placeBar.season),
      shop: doorTo("shop", words.placeBar.shop),
      chat: { ...doorTo("chat", words.placeBar.chat), count: 3 },
    };
  },
  about: doorTo("about", words.launcherHome.about),
  settings: doorTo("settings", words.profile.settings),
  inbox: { iconUrl: iconUrl("mail"), word: words.inbox.title, href: "/inbox" },
  rank: formatOrdinal(727),
  player: { name: "Maelis", portraitUrl: null, tier: "gold" },
  signIn: null,
  follow: vi.fn(),
} satisfies PlaceDoors;
