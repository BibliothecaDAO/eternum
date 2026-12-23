import { button, loadingRows, panel, portrait, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { COMMUNITY_LINKS, REALMS_WORLD_LINK } from "@/shell/frame/footer-links";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import type { AlertSettings } from "@/shell/profile/alert-settings";
import { deviceBarrier, deviceSwitch } from "./alerts-window";
import { settingRow } from "./setting-row";
import { smallWindow, type SmallWindow } from "./small-window";
import type { SignInMethod } from "./use-sign-in-methods";

const FACE = 32;
const GROUP_GAP = 14;
const QUIET_HEIGHT = 44;
const ROW_ROOM = 16;
const LEAST_GAP = 8;
const NETWORK = { height: 52, icon: 26 } as const;

export type SettingsPart =
  | "sound"
  | "graphics"
  | "shortcuts"
  | "name"
  | "sign-in"
  | "alerts"
  | "devices"
  | "news"
  | "sign-out"
  | "deletion";

export interface SettingsPlayer {
  name: string;
  portraitUrl: string | null;
  methods: readonly SignInMethod[];
  deviceCount: number | null;
  alerts: AlertSettings;
}

interface SettingsMenu {
  player: SettingsPlayer | "unread" | null;
  hasShortcuts: boolean;
  newsUnread: boolean;
  signIn: () => void;
  open: (part: SettingsPart) => void;
  openGuide: () => void;
  openText: (path: string) => void;
  install: (() => void) | null;
  leaveGame?: () => void;
  close: () => void;
}

const menuRow = (row: Omit<Parameters<typeof settingRow>[0], "bare">): UiBox => settingRow({ ...row, bare: true });

export const settingsMenu = (view: SettingsMenu): SmallWindow =>
  smallWindow({
    title: words.profile.settings,
    close: view.close,
    gap: GROUP_GAP,
    actions: view.leaveGame && [button(words.settings.leaveGame, view.leaveGame, { kind: "secondary" })],
    body: (width) => [
      column(gameRows(view)),
      column(personRows(view)),
      column(helpRows(view)),
      isSignedIn(view.player) && column(leavingRows(view)),
      communityLine(width, view.openText),
      quietLine(width, view.openText),
    ],
  });

const isSignedIn = (player: SettingsMenu["player"]): player is SettingsPlayer => player !== null && player !== "unread";

const partRow = (
  { open }: SettingsMenu,
  part: SettingsPart,
  row: Omit<Parameters<typeof menuRow>[0], "press" | "opens">,
): UiBox => menuRow({ ...row, press: () => open(part), opens: true });

const gameRows = (view: SettingsMenu): UiChildren => [
  partRow(view, "sound", { lead: "volume", title: words.settings.sound }),
  partRow(view, "graphics", { lead: "eye", title: words.settings.graphics }),
  view.hasShortcuts && partRow(view, "shortcuts", { lead: "info", title: words.settings.shortcuts }),
];

const personRows = (view: SettingsMenu): UiChildren => {
  if (view.player === "unread") return [loadingRows(words.homeStep.loading, 2)];
  if (view.player === null)
    return [menuRow({ lead: "person", title: words.app.signIn, press: view.signIn, opens: true })];
  return accountRows(view, view.player);
};

const helpRows = (view: SettingsMenu): UiChildren => [
  menuRow({ lead: "book", title: words.profile.guide, press: view.openGuide, opens: true }),
  partRow(view, "news", {
    lead: "news",
    title: words.app.whatsNew,
    value: view.newsUnread ? words.chat.unread : undefined,
  }),
  view.install && menuRow({ lead: "download", title: words.profile.install, press: view.install }),
];

const leavingRows = (view: SettingsMenu): UiChildren => [
  partRow(view, "sign-out", { lead: "exit", title: words.profile.signOut }),
  partRow(view, "deletion", { lead: "trash", title: words.accountDeletion.title, danger: true }),
];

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

const accountRows = (
  view: SettingsMenu,
  { name, portraitUrl, methods, deviceCount, alerts }: SettingsPlayer,
): UiChildren => [
  alertsRow(view, alerts.device),
  partRow(view, "name", { lead: portrait(portraitUrl, false, FACE), title: words.profile.name, value: name }),
  partRow(view, "sign-in", {
    lead: "person",
    title: words.profile.signInMethods,
    value: methods.map((method) => method.name).join(", ") || undefined,
  }),
  partRow(view, "devices", {
    lead: "lock",
    title: words.profile.devices,
    value: deviceCount === null ? undefined : String(deviceCount),
  }),
];

const alertsRow = (view: SettingsMenu, device: AlertSettings["device"]): UiBox => {
  const barrier = deviceBarrier(device);
  const alerts = { lead: "notifications", title: words.profile.notifications } as const;
  if (barrier) return partRow(view, "alerts", { ...alerts, mark: barrier });
  return menuRow({
    ...alerts,
    controls: [deviceSwitch(device, words.profile.notifications)],
    press: () => view.open("alerts"),
  });
};
