import { badge, button, loadingRows, panel, portrait, TONE, TYPE } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { COMMUNITY_LINKS, REALMS_WORLD_LINK } from "@/shell/frame/footer-links";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import type { AlertSettings } from "@/shell/profile/alert-settings";
import { deviceSwitch } from "./alerts-window";
import { settingRow } from "./setting-row";
import { smallWindow, type SmallWindow } from "./small-window";
import type { SignInMethod } from "./use-sign-in-methods";

const FACE = 38;
const NETWORK = { height: 52, icon: 24 } as const;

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

export const settingsMenu = (view: SettingsMenu): SmallWindow => {
  const player = view.player === "unread" ? null : view.player;
  const opensPart = (lead: IconMeaning, title: string, part: SettingsPart) =>
    settingRow({ lead, title, press: () => view.open(part), opens: true });
  return smallWindow({
    title: words.profile.settings,
    close: view.close,
    gap: 6,
    actions: view.leaveGame && [button(words.settings.leaveGame, view.leaveGame, { kind: "secondary" })],
    body: () => [
      opensPart("volume", words.settings.sound, "sound"),
      opensPart("eye", words.settings.graphics, "graphics"),
      view.hasShortcuts && opensPart("info", words.settings.shortcuts, "shortcuts"),
      ...personRows(view),
      player &&
        settingRow({
          lead: "lock",
          title: words.profile.devices,
          value: player.deviceCount === null ? undefined : String(player.deviceCount),
          press: () => view.open("devices"),
          opens: true,
        }),
      settingRow({ lead: "book", title: words.profile.guide, press: view.openGuide, opens: true }),
      settingRow({
        lead: "news",
        title: words.app.whatsNew,
        mark: view.newsUnread ? badge({ label: words.chat.unread }) : undefined,
        press: () => view.open("news"),
        opens: true,
      }),
      view.install && settingRow({ lead: "download", title: words.profile.install, press: view.install }),
      player && settingRow({ lead: "exit", title: words.profile.signOut, press: () => view.open("sign-out") }),
      player &&
        settingRow({
          lead: "trash",
          title: words.accountDeletion.title,
          danger: true,
          press: () => view.open("deletion"),
        }),
      communityLine(view.openText),
      quietLine(view.openText),
    ],
  });
};

const personRows = ({ player, open, signIn }: SettingsMenu): UiBox[] => {
  if (player === "unread") return [loadingRows(words.homeStep.loading, 2)];
  if (player === null) return [settingRow({ lead: "person", title: words.app.signIn, press: signIn, opens: true })];
  return accountRows(player, open);
};

const QUIET_LINKS = [
  { word: words.footer.short.terms, to: SHELL_ROUTE_PATHS.terms },
  { word: words.footer.short.privacy, to: SHELL_ROUTE_PATHS.privacy },
  { word: words.footer.short.credits, to: SHELL_ROUTE_PATHS.credits },
  REALMS_WORLD_LINK,
];

const communityLine = (open: (path: string) => void): UiBox =>
  row(
    COMMUNITY_LINKS.map(({ word, to, icon }) => ({
      ...panel({
        key: word,
        face: "quiet",
        height: NETWORK.height,
        grow: 1,
        gap: 4,
        align: "center",
        justify: "center",
        href: to,
        press: () => open(to),
        voice: "click",
        body: [image(iconUrl(icon), NETWORK.icon), text(word, TYPE.label, TONE.muted, { lines: 1 })],
      }),
      growsFromItself: true,
    })),
    { element: { tag: "section", label: words.footer.community } },
  );

const quietLine = (open: (path: string) => void): UiBox =>
  row(
    QUIET_LINKS.map(({ word, to }) => ({
      ...button(word, () => open(to), { kind: "quiet", size: "small", href: to, grow: 1 }),
      growsFromItself: true,
    })),
    { gap: 8 },
  );

const accountRows = ({ name, portraitUrl, methods, alerts }: SettingsPlayer, open: SettingsMenu["open"]) => [
  settingRow({
    lead: "notifications",
    title: words.profile.notifications,
    controls: [deviceSwitch(alerts.device, words.profile.notifications)],
    press: () => open("alerts"),
  }),
  settingRow({
    lead: portrait(portraitUrl, false, FACE),
    title: words.profile.name,
    value: name,
    press: () => open("name"),
    opens: true,
  }),
  settingRow({
    lead: "person",
    title: words.profile.signInMethods,
    value: methods.map((method) => method.name).join(", ") || undefined,
    press: () => open("sign-in"),
    opens: true,
  }),
];
