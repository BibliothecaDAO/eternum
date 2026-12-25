import { button, loadingRows, portrait } from "@/three/ui/ui-kit";
import { column, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import type { AlertSettings } from "@/shell/profile/alert-settings";
import { deviceBarrier, deviceSwitch } from "./alerts-window";
import { guideRow, linkLines } from "./link-lines";
import { settingRow } from "./setting-row";
import { smallWindow, type SmallWindow } from "./small-window";
import type { SignInMethod } from "./use-sign-in-methods";

const FACE = 32;
const GROUP_GAP = 14;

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
  hasLinks: boolean;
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
      ...(view.hasLinks ? linkLines(width, view.openText) : []),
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
  view.hasLinks && guideRow(view.openGuide),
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
