import { sharedWords } from "@bibliothecadao/types";

import { badge, portrait } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { AlertSettings } from "@/shell/profile/alert-settings";
import { deviceSwitch } from "./alerts-window";
import { settingRow } from "./setting-row";
import { smallWindow, type SmallWindow } from "./small-window";
import type { SignInMethod } from "./use-sign-in-methods";
import { switchNode } from "./window-kit";

const FACE = 38;

export type SettingsPart = "name" | "sign-in" | "alerts" | "devices" | "sign-out" | "deletion";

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
  openNews: () => void;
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
        press: view.openNews,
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
    ],
  });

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
