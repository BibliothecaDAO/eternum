import { LANGUAGE, LANGUAGE_NAMES, languages, type Language } from "@bibliothecadao/types";
import type { BuildVersion } from "@/config/build-version";
import type { AlertSettings } from "@/shell/profile/alert-settings";
import type { UiLook } from "@/three/ui/ui-look";
import { windowKit } from "@/three/game-ui/window-kit";
import { kitOf, placePicture } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { LANGUAGE_FLAGS, REALMS_MARK } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { alertLines, deviceControl } from "./alert-lines";
import { deletionLines } from "./deletion-lines";
import { deviceLines } from "./device-lines";
import { linkLines } from "./link-lines";
import { profileForm, type ProfileForm } from "./profile-window";
import { serviceFailure } from "./service-failure";
import { shortcutLines } from "./shortcut-lines";
import { smallWindow, type SmallWindow } from "./small-window";
import type { AccountDeletion } from "./use-account-deletion";
import type { DevicesView, DeviceView } from "./use-devices";
import type { SignInMethod } from "./use-sign-in-methods";

const FACE = 28;
const COMPUTER_WIDTH = 560;
const GROUPS_GAP = 10;
const FOLD_SIDES = 30;

export type SettingsFold = "language" | "name" | "alerts" | "devices" | "deletion" | "shortcuts" | "about";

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

export type SettingsAccount = SettingsPlayer | { retry: (() => void) | null } | null;

export type LanguageChoice = { code: Language; status: "loading" | "failed" };

interface SettingsSheet {
  language: { choice: LanguageChoice | undefined; choose: (code: Language) => void };
  player: SettingsAccount;
  sound: (look: UiLook) => UiBox | null;
  graphics: (phone: boolean) => UiChildren;
  links: { guide: string; open: (address: string) => void } | null;
  build: (BuildVersion & { open: (address: string) => void }) | null;
  hasShortcuts: boolean;
  open: SettingsFold | null;
  toggle: (fold: SettingsFold) => void;
  signIn: () => void;
  install: (() => void) | null;
  leaveGame?: () => void;
  close: () => void;
}

export const settingsSheet = (view: SettingsSheet, look: UiLook = windowKit().look): SmallWindow => {
  const { button, card, loadingRows, paneGroup, paneLine, portrait } = kitOf(look);
  const { tone: TONE, type: TYPE } = look;
  const guideAction = ({ guide, open }: NonNullable<SettingsSheet["links"]>) =>
    button(words.profile.guide, () => open(guide), { grow: 1, iconUrl: courtIcon("guide"), href: guide });

  const playGroups = (view: SettingsSheet, phone: boolean): UiChildren => [
    foldLine(
      view,
      "language",
      {
        lead: REALMS_MARK.small,
        title: words.settings.language,
        mark: image(LANGUAGE_FLAGS[LANGUAGE], 32, { height: 24 }),
      },
      () => languageChoices(view.language),
    ),
    view.sound(look),
    paneGroup(words.settings.graphics, [
      ...view.graphics(phone),
      view.hasShortcuts &&
        foldLine(view, "shortcuts", { lead: courtIcon("info"), title: words.settings.shortcuts }, shortcutLines),
    ]),
  ];

  const languageChoices = ({ choice, choose }: SettingsSheet["language"]): UiChildren => {
    const loading = choice?.status === "loading";
    const columns = 4;
    const choices = languages.map((code) => ({
      ...card({
        title: LANGUAGE_NAMES[code],
        pictureUrl: LANGUAGE_FLAGS[code],
        pictureOnly: true,
        pictureSize: 40,
        chosen: code === LANGUAGE,
        attributes: { lang: code },
        press: loading ? undefined : () => void choose(code),
      }),
      grow: 1,
    }));
    return [
      loading && loadingRows(words.homeStep.loading + " · " + LANGUAGE_NAMES[choice.code], "ring"),
      choice?.status === "failed" &&
        button(words.tryAgain + " · " + LANGUAGE_NAMES[choice.code], () => void choose(choice.code)),
      ...Array.from({ length: Math.ceil(choices.length / columns) }, (_, index) =>
        row(choices.slice(index * columns, (index + 1) * columns), { gap: 6 }),
      ),
    ];
  };

  const playerGroups = (view: SettingsSheet, width: number): UiChildren => {
    const player = view.player && "retry" in view.player ? null : view.player;
    return [
      paneGroup(words.settings.account, accountLines(view, width)),
      paneGroup(words.footer.realms, [
        view.install && installLine(view.install),
        view.links && aboutLine(view, view.links),
        player && signOutLine(player),
        player && deletionLine(view, player, width),
        view.build && buildLine(view.build),
      ]),
    ];
  };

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
    if (player && "retry" in player)
      return [player.retry ? serviceFailure("identity", player.retry) : loadingRows(words.homeStep.loading, 2)];
    if (player === null)
      return [
        paneLine({
          lead: courtIcon("person"),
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
          lead: courtIcon("notifications"),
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
          lead: courtIcon("lock"),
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
      lead: courtIcon("person"),
      title: words.profile.signInMethods,
      detail: methods.map(({ icon, name }) => (icon === "mail" ? email : name)).join(", ") || undefined,
    });

  const deviceCount = ({ devices }: DevicesView): UiNode | undefined =>
    devices ? told(devices.length === 0 ? words.settings.noDevice : String(devices.length)) : undefined;

  const installLine = (install: () => void): UiBox =>
    paneLine({
      lead: courtIcon("download"),
      title: words.profile.install,
      detail: words.settings.installLine,
      press: install,
    });

  const aboutLine = (view: SettingsSheet, { guide, open }: NonNullable<SettingsSheet["links"]>): UiBox =>
    foldLine(
      view,
      "about",
      {
        lead: courtIcon("info"),
        title: words.settings.aboutRealms,
        detail: view.leaveGame ? undefined : words.settings.aboutLine,
      },
      () => linkLines(view.leaveGame ? null : guide, open),
    );

  const buildLine = ({ name, address, open }: NonNullable<SettingsSheet["build"]>): UiBox =>
    paneLine({ lead: courtIcon("info"), title: words.settings.version, mark: told(name), press: () => open(address) });

  const signOutLine = ({ askSignOut }: SettingsPlayer): UiBox =>
    paneLine({
      lead: courtIcon("exit"),
      title: words.profile.signOut,
      press: askSignOut,
    });

  const deletionLine = (view: SettingsSheet, { deletion }: SettingsPlayer, width: number): UiBox =>
    foldLine(view, "deletion", { lead: courtIcon("trash"), title: words.accountDeletion.title, danger: true }, () =>
      deletionLines(deletion, width - FOLD_SIDES),
    );
  return smallWindow(
    {
      title: words.profile.settings,
      iconUrl: placePicture("settings"),
      close: view.close,
      computerWidth: COMPUTER_WIDTH,
      actions: view.leaveGame && [
        view.links && guideAction(view.links),
        button(words.settings.leaveGame, view.leaveGame, { grow: 1, iconUrl: courtIcon("exit") }),
      ],
      body: (width, _height, phone) => [
        column([...playGroups(view, phone), ...playerGroups(view, width)], { gap: GROUPS_GAP }),
      ],
    },
    look,
  );
};
