import { formatOrdinal } from "@bibliothecadao/types";
import { vi } from "vitest";

import type { PlaceDoors } from "@/launcher/place-frame";
import { placePicture } from "@/three/constants/kit-pictures";
import { words } from "@/ui/design-system/kit/words";

const doorTo = (place: "skins" | "season" | "shop" | "chat" | "settings", word: string) => ({
  iconUrl: placePicture(place),
  word,
  href: `/${place}`,
});
export const WAYS = {
  doors: {
    skins: doorTo("skins", words.launcherHome.skins),
    season: { ...doorTo("season", words.desktopAppPlace.season), line: formatOrdinal(727) },
    shop: doorTo("shop", words.desktopAppPlace.shop),
    chat: { ...doorTo("chat", words.chat.chat), count: 3 },
  },
  settings: doorTo("settings", words.profile.settings),
  order: 1,
  follow: vi.fn(),
} satisfies PlaceDoors;
