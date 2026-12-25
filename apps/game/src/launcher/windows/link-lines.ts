import { COMMUNITY_LINKS, REALMS_WORLD_LINK } from "@/shell/frame/footer-links";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import { panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { settingRow } from "./setting-row";

const QUIET_HEIGHT = 44;
const ROW_ROOM = 16;
const LEAST_GAP = 8;
const NETWORK = { height: 52, icon: 26 } as const;

const QUIET_LINKS = [
  { word: words.footer.short.terms, to: SHELL_ROUTE_PATHS.terms },
  { word: words.footer.short.privacy, to: SHELL_ROUTE_PATHS.privacy },
  { word: words.footer.short.credits, to: SHELL_ROUTE_PATHS.credits },
  REALMS_WORLD_LINK,
];

interface QuietLink {
  word: string;
  to: string;
  width: number;
  height: number;
  body: UiChildren;
}

const linkLine = (links: readonly QuietLink[], width: number, open: (path: string) => void): UiBox => {
  const spare = width - links.reduce((sum, link) => sum + link.width, 0);
  const gaps = links.length - 1;
  const between = Math.max(LEAST_GAP, Math.floor((spare - 2 * ROW_ROOM) / gaps));
  const room = Math.floor((spare - between * gaps) / 2);
  const half = between / 2;
  return row(
    links.map(({ word, to, height, body, width: wide }, at) => {
      const [left, right] = [at === 0 ? room : half, at === gaps ? room : half];
      return panel({
        key: word,
        face: "bare",
        width: left + wide + right,
        height,
        pad: [0, right, 0, left],
        gap: 4,
        align: "center",
        justify: "center",
        href: to,
        press: () => open(to),
        voice: "click",
        body,
      });
    }),
  );
};

const wordWidth = (word: string): number => Math.ceil(textWidth(word, TYPE.label));

const communityLine = (width: number, open: (path: string) => void): UiBox =>
  column(
    [
      linkLine(
        COMMUNITY_LINKS.map(({ word, to, icon }) => ({
          word,
          to,
          width: Math.max(NETWORK.icon, wordWidth(word)),
          height: NETWORK.height,
          body: [image(iconUrl(icon), NETWORK.icon), text(word, TYPE.label, TONE.ink, { lines: 1 })],
        })),
        width,
        open,
      ),
    ],
    { element: { tag: "section", label: words.footer.community } },
  );

const quietLine = (width: number, open: (path: string) => void): UiBox =>
  linkLine(
    QUIET_LINKS.map(({ word, to }) => ({
      word,
      to,
      width: wordWidth(word),
      height: QUIET_HEIGHT,
      body: [text(word, TYPE.label, TONE.muted, { lines: 1 })],
    })),
    width,
    open,
  );

export const guideRow = (press: () => void): UiBox =>
  settingRow({ lead: "book", title: words.profile.guide, press, opens: true, bare: true });

export const linkLines = (width: number, open: (path: string) => void): readonly UiBox[] => [
  communityLine(width, open),
  quietLine(width, open),
];

export const openInNewTab = (address: string) => void window.open(address, "_blank", "noopener,noreferrer");
