import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

import { COMMUNITY, HOW_TO_PLAY, MARKET } from "../community";
import { WHATS_NEW_PATH } from "../news/news-route";
import { LEGAL_PAGES } from "./legal-pages";

type FooterLink = { word: string; to: string; icon?: IconMeaning };

const REALMS_WORLD = "https://realms.world";

export const FOOTER_COLUMNS: readonly { title: string; links: readonly FooterLink[] }[] = [
  {
    title: words.footer.community,
    links: COMMUNITY.map((place) => ({ word: place.name, to: place.href, icon: place.icon })),
  },
  {
    title: words.footer.realms,
    links: [
      { word: words.app.whatsNew, to: WHATS_NEW_PATH },
      { word: words.profile.guide, to: HOW_TO_PLAY },
      { word: words.app.market, to: MARKET },
      { word: "realms.world", to: REALMS_WORLD },
    ],
  },
  {
    title: words.footer.legal,
    links: LEGAL_PAGES,
  },
];
