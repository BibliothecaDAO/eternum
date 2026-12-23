import { button, loadingRows, panel, portrait, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiInsets } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { COMMUNITY_LINKS, REALMS_WORLD_LINK } from "@/shell/frame/footer-links";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import type { AlertSettings } from "@/shell/profile/alert-settings";
import { deviceSwitch } from "./alerts-window";
import { settingRow } from "./setting-row";
import { smallWindow, type SmallWindow } from "./small-window";
import type { SignInMethod } from "./use-sign-in-methods";

const FACE = 32;
const GROUP_GAP = 14;
const QUIET_HEIGHT = 44;
const LEAST_PRESS = 44;
const ROW_ROOM = 16;
const LINK_ROOM = 2;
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
    body: () => [
      column(gameRows(view)),
      column(personRows(view)),
      column(helpRows(view)),
      isSignedIn(view.player) && column(leavingRows(view)),
      communityLine(view.openText),
      quietLine(view.openText),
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

const withinRows = (at: number, links: readonly unknown[]): UiInsets => [
  0,
  at === links.length - 1 ? ROW_ROOM : LINK_ROOM,
  0,
  at === 0 ? ROW_ROOM : LINK_ROOM,
];

const networkWidth = (word: string, [, right, , left]: UiInsets): number =>
  Math.max(LEAST_PRESS, left + Math.max(NETWORK.icon, Math.ceil(textWidth(word, TYPE.label))) + right);

const communityLine = (open: (path: string) => void): UiBox =>
  row(
    COMMUNITY_LINKS.map(({ word, to, icon }, at) =>
      panel({
        key: word,
        face: "bare",
        width: networkWidth(word, withinRows(at, COMMUNITY_LINKS)),
        pad: withinRows(at, COMMUNITY_LINKS),
        height: NETWORK.height,
        gap: 4,
        align: "center",
        justify: "center",
        href: to,
        press: () => open(to),
        voice: "click",
        body: [image(iconUrl(icon), NETWORK.icon), text(word, TYPE.label, TONE.ink, { lines: 1 })],
      }),
    ),
    { justify: "between", element: { tag: "section", label: words.footer.community } },
  );

const quietLine = (open: (path: string) => void): UiBox =>
  row(
    QUIET_LINKS.map(({ word, to }, at) =>
      panel({
        key: word,
        face: "bare",
        height: QUIET_HEIGHT,
        pad: withinRows(at, QUIET_LINKS),
        align: "center",
        justify: "center",
        href: to,
        press: () => open(to),
        voice: "click",
        body: [text(word, TYPE.label, TONE.muted, { lines: 1 })],
      }),
    ),
    { justify: "between" },
  );

const accountRows = (
  view: SettingsMenu,
  { name, portraitUrl, methods, deviceCount, alerts }: SettingsPlayer,
): UiChildren => [
  menuRow({
    lead: "notifications",
    title: words.profile.notifications,
    controls: [deviceSwitch(alerts.device, words.profile.notifications)],
    press: () => view.open("alerts"),
  }),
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
