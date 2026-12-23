import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

import { COMMUNITY, HOW_TO_PLAY, MARKET } from "../community";
import { WHATS_NEW_PATH } from "../news/news-route";
import { LEGAL_PAGES } from "./legal-pages";

type FooterLink = { word: string; to: string; icon?: IconMeaning };

export const COMMUNITY_LINKS = COMMUNITY.map(({ name, href, icon }) => ({ word: name, to: href, icon }));
export const REALMS_WORLD_LINK = { word: "realms.world", to: "https://realms.world" } as const satisfies FooterLink;

export const FOOTER_COLUMNS: readonly { title: string; links: readonly FooterLink[] }[] = [
  {
    title: words.footer.community,
    links: COMMUNITY_LINKS,
  },
  {
    title: words.footer.realms,
    links: [
      { word: words.app.whatsNew, to: WHATS_NEW_PATH },
      { word: words.profile.guide, to: HOW_TO_PLAY },
      { word: words.app.market, to: MARKET },
      REALMS_WORLD_LINK,
    ],
  },
  {
    title: words.footer.legal,
    links: LEGAL_PAGES,
  },
];
