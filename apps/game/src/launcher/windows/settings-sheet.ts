import type { AlertSettings } from "@/shell/profile/alert-settings";
import { button, loadingRows, paneGroup, paneLine, portrait, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { alertLines, deviceControl } from "./alert-lines";
import { deletionLines } from "./deletion-lines";
import { deviceLines } from "./device-lines";
import { linkLines } from "./link-lines";
import { releaseLines, type ReleaseNotes } from "./news-window";
import { profileForm, type ProfileForm } from "./profile-window";
import { shortcutLines } from "./shortcut-lines";
import { smallWindow, type SmallWindow } from "./small-window";
import type { AccountDeletion } from "./use-account-deletion";
import type { DevicesView, DeviceView } from "./use-devices";
import type { SignInMethod } from "./use-sign-in-methods";

const FACE = 28;
const COMPUTER = { width: 900, column: 500, between: 44 } as const;
const GROUPS_GAP = 10;
const SCROLL_ROOM = 14;
const FOLD_SIDES = 30;

export type SettingsFold = "name" | "alerts" | "devices" | "news" | "deletion" | "shortcuts" | "about";

export interface SettingsPlayer {
  name: string;
  email: string;
  portraitUrl: string | null;
  profile: ProfileForm;
  methods: readonly SignInMethod[];
  alerts: AlertSettings;
  devices: DevicesView;
  deletion: AccountDeletion;
  askRemoval: (device: DeviceView) => void;
  askSignOut: () => void;
}

interface SettingsSheet {
  player: SettingsPlayer | "unread" | null;
  sound: UiChildren;
  graphics: (phone: boolean) => UiChildren;
  news: ReleaseNotes;
  newsUnread: boolean;
  links: { guide: string; open: (address: string) => void } | null;
  hasShortcuts: boolean;
  open: SettingsFold | null;
  toggle: (fold: SettingsFold) => void;
  signIn: () => void;
  install: (() => void) | null;
  leaveGame?: () => void;
  close: () => void;
}

export const settingsSheet = (view: SettingsSheet): SmallWindow =>
  smallWindow({
    title: words.profile.settings,
    close: view.close,
    computerWidth: COMPUTER.width,
    actions: view.leaveGame && [button(words.settings.leaveGame, view.leaveGame, { kind: "secondary" })],
    body: (width, height, phone) => {
      if (phone) return [column([...playGroups(view, true), ...playerGroups(view, width)], { gap: GROUPS_GAP })];
      const half = (width - COMPUTER.between) / 2;
      const tall = Math.min(COMPUTER.column, height);
      return [
        row(
          [
            column(playGroups(view, false), { width: half, gap: GROUPS_GAP }),
            column(
              [
                column(playerGroups(view, half - SCROLL_ROOM), {
                  gap: GROUPS_GAP,
                  pad: [0, SCROLL_ROOM, 0, 0],
                  scroll: { maxHeight: tall },
                }),
              ],
              { width: half, height: tall },
            ),
          ],
          { gap: COMPUTER.between, align: "start" },
        ),
      ];
    },
  });

const playGroups = (view: SettingsSheet, phone: boolean): UiChildren => [
  paneGroup(words.settings.sound, view.sound),
  paneGroup(words.settings.graphics, [
    ...view.graphics(phone),
    view.hasShortcuts &&
      foldLine(view, "shortcuts", { lead: iconUrl("info"), title: words.settings.shortcuts }, shortcutLines),
  ]),
];

const playerGroups = (view: SettingsSheet, width: number): UiChildren => {
  const player = isSignedIn(view.player) ? view.player : null;
  return [
    paneGroup(words.settings.account, accountLines(view, width)),
    paneGroup(words.footer.realms, [
      newsLine(view),
      view.install && installLine(view.install),
      view.links && aboutLine(view, view.links),
      player && signOutLine(player),
      player && deletionLine(view, player, width),
    ]),
  ];
};

const isSignedIn = (player: SettingsSheet["player"]): player is SettingsPlayer =>
  player !== null && player !== "unread";

type LineOptions = Parameters<typeof paneLine>[0];

const foldLine = (
  { open, toggle }: SettingsSheet,
  fold: SettingsFold,
  line: LineOptions,
  body: () => UiChildren,
): UiBox => paneLine({ ...line, key: fold, fold: { open: open === fold, toggle: () => toggle(fold), body } });

const told = (word: string, tint = TONE.muted): UiNode => text(word, TYPE.labelStrong, tint, { lines: 1 });

const accountLines = (view: SettingsSheet, width: number): UiChildren => {
  const { player } = view;
  if (player === "unread") return [loadingRows(words.homeStep.loading, 2)];
  if (player === null)
    return [
      paneLine({
        lead: iconUrl("person"),
        title: words.app.signIn,
        detail: words.settings.signInLine,
        press: view.signIn,
      }),
    ];
  return [
    foldLine(
      view,
      "name",
      { lead: portrait(player.portraitUrl, false, FACE), title: player.name, detail: words.settings.nameLine },
      () => profileForm(player.profile, width - FOLD_SIDES),
    ),
    signInLine(player),
    foldLine(
      view,
      "alerts",
      {
        lead: iconUrl("notifications"),
        title: words.profile.notifications,
        detail: words.settings.alertsLine,
        end: [deviceControl(player.alerts.device, words.profile.notifications)],
      },
      () => alertLines(player.alerts),
    ),
    foldLine(
      view,
      "devices",
      {
        lead: iconUrl("lock"),
        title: words.profile.devices,
        detail: words.settings.devicesLine,
        mark: deviceCount(player.devices),
      },
      () => deviceLines(player.devices, player.askRemoval),
    ),
  ];
};

const signInLine = ({ methods, email }: SettingsPlayer): UiBox =>
  paneLine({
    lead: iconUrl("person"),
    title: words.profile.signInMethods,
    detail: methods.map(({ icon, name }) => (icon === "mail" ? email : name)).join(", ") || undefined,
  });

const deviceCount = ({ devices }: DevicesView): UiNode | undefined =>
  devices ? told(devices.length === 0 ? words.settings.noDevice : String(devices.length)) : undefined;

const newsLine = (view: SettingsSheet): UiBox =>
  foldLine(
    view,
    "news",
    {
      lead: iconUrl("news"),
      title: words.app.whatsNew,
      detail: words.settings.newsLine,
      mark: view.newsUnread ? told(words.settings.newsUnread, TONE.gold) : undefined,
    },
    () => releaseLines(view.news),
  );

const installLine = (install: () => void): UiBox =>
  paneLine({
    lead: iconUrl("download"),
    title: words.profile.install,
    detail: words.settings.installLine,
    end: [button(words.profile.install, install, { size: "small" })],
  });

const aboutLine = (view: SettingsSheet, { guide, open }: NonNullable<SettingsSheet["links"]>): UiBox =>
  foldLine(
    view,
    "about",
    { lead: iconUrl("info"), title: words.settings.aboutRealms, detail: words.settings.aboutLine },
    () => linkLines(guide, open),
  );

const signOutLine = ({ askSignOut }: SettingsPlayer): UiBox =>
  paneLine({
    lead: iconUrl("exit"),
    title: words.profile.signOut,
    end: [button(words.profile.signOut, askSignOut, { size: "small" })],
  });

const deletionLine = (view: SettingsSheet, { deletion }: SettingsPlayer, width: number): UiBox =>
  foldLine(view, "deletion", { lead: iconUrl("trash"), title: words.accountDeletion.title, danger: true }, () =>
    deletionLines(deletion, width - FOLD_SIDES),
  );
