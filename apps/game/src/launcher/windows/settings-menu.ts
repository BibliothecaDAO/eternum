import { sharedWords } from "@bibliothecadao/types";

import { badge, button, portrait, switchNode } from "@/three/ui/ui-kit";
import { row, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import type { AlertSettings } from "@/shell/profile/alert-settings";
import { deviceSwitch } from "./alerts-window";
import { settingRow } from "./setting-row";
import { smallWindow, type SmallWindow } from "./small-window";
import type { SignInMethod } from "./use-sign-in-methods";

const FACE = 38;

export type SettingsPart = "name" | "sign-in" | "alerts" | "devices" | "news" | "sign-out" | "deletion";

export interface SettingsPlayer {
  name: string | null;
  portraitUrl: string | null;
  methods: readonly SignInMethod[];
  deviceCount: number | null;
  alerts: AlertSettings;
}

interface SettingsMenu {
  player: SettingsPlayer | null;
  music: boolean;
  setMusic: (on: boolean) => void;
  newsUnread: boolean;
  signIn: () => void;
  open: (part: SettingsPart) => void;
  openGuide: () => void;
  openText: (path: string) => void;
  close: () => void;
}

export const settingsMenu = (view: SettingsMenu): SmallWindow =>
  smallWindow({
    title: words.profile.settings,
    close: view.close,
    gap: 6,
    body: () => [
      ...(view.player
        ? accountRows(view.player, view.open)
        : [settingRow({ lead: "person", title: words.app.signIn, press: view.signIn, opens: true })]),
      settingRow({
        lead: "music",
        title: words.profile.music,
        controls: [switchNode({ label: words.profile.music, on: view.music, change: view.setMusic })],
      }),
      view.player &&
        settingRow({
          lead: "lock",
          title: words.profile.devices,
          value: view.player.deviceCount === null ? undefined : String(view.player.deviceCount),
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
      view.player && settingRow({ lead: "exit", title: words.profile.signOut, press: () => view.open("sign-out") }),
      view.player &&
        settingRow({
          lead: "trash",
          title: words.accountDeletion.title,
          danger: true,
          press: () => view.open("deletion"),
        }),
      legalTexts(view.openText),
    ],
  });

const LEGAL_TEXTS = [
  { word: words.footer.short.terms, path: SHELL_ROUTE_PATHS.terms },
  { word: words.footer.short.privacy, path: SHELL_ROUTE_PATHS.privacy },
  { word: words.footer.short.credits, path: SHELL_ROUTE_PATHS.credits },
];

const legalTexts = (open: (path: string) => void): UiBox =>
  row(
    LEGAL_TEXTS.map(({ word, path }) =>
      button(word, () => open(path), { kind: "quiet", size: "small", href: path, grow: 1 }),
    ),
    { gap: 8 },
  );

const accountRows = ({ name, portraitUrl, methods, alerts }: SettingsPlayer, open: SettingsMenu["open"]) => [
  settingRow({
    lead: portrait(portraitUrl, false, FACE),
    title: words.profile.name,
    value: name ?? sharedWords.unknown,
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
  settingRow({
    lead: "notifications",
    title: words.profile.notifications,
    controls: [deviceSwitch(alerts.device, words.profile.notifications)],
    press: () => open("alerts"),
  }),
];
