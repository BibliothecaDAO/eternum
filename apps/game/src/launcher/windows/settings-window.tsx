import type { Session } from "@realms-world/identity";
import { Suspense, useState } from "react";

import { DOCS_ADDRESS } from "@/config/app-address";
import { signOutIdentitySession, useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { useInstall } from "@/pwa/install-state";
import { useRealmsPlayer } from "@/shell/herald";
import { useNewestNoteRead } from "@/shell/news/newest-note";
import { useOwnName } from "@/shell/own-name";
import { type AlertSettings, useAlertSettings } from "@/shell/profile/alert-settings";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { isCoarsePointer } from "@/utils/pointer";
import { lazyComponent } from "@/utils/lazy-component";
import { words } from "@/ui/design-system/kit/words";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";

import { AlertsWindow } from "./alerts-window";
import { DeletionWindow } from "./deletion-window";
import { DevicesWindow } from "./devices-window";
import { GraphicsWindow } from "./graphics-window";
import { openInNewTab } from "./link-lines";
import { NewsWindow } from "./news-window";
import { ProfileWindow } from "./profile-window";
import { settingsMenu, type SettingsPart, type SettingsPlayer } from "./settings-menu";
import { ShortcutsWindow } from "./shortcuts-window";
import { SignInMethodsWindow } from "./sign-in-methods-window";
import { questionWindow } from "./small-window";
import { type DevicesView, useDevices } from "./use-devices";
import { type SignInMethod, useSignInMethods } from "./use-sign-in-methods";
import { useSmallWindow } from "./window-slot";

const SoundWindow = lazyComponent(() => import("./sound-window"), "SoundWindow");

interface SettingsMatch {
  guide: string;
  leave: () => void;
}

type PartForAnyone = "sound" | "graphics" | "shortcuts" | "news";

export const SettingsWindow = ({
  opensAt = "menu",
  match,
  onClose,
}: {
  opensAt?: SettingsPart | "menu";
  match?: SettingsMatch;
  onClose: () => void;
}) => {
  const [part, setPart] = useState(opensAt);
  const identity = useIdentitySession();
  const player = identity.status === "signed-in" ? identity.session.user.id : null;
  const [openedFor, setOpenedFor] = useState(player);
  if (player !== openedFor) {
    setOpenedFor(player);
    if (openedFor !== null) setPart("menu");
  }
  const back = () => setPart("menu");
  if (part === "sound")
    return (
      <Suspense fallback={null}>
        <SoundWindow inMatch={match !== undefined} onClose={back} />
      </Suspense>
    );
  if (part === "graphics") return <GraphicsWindow onClose={back} />;
  if (part === "shortcuts") return <ShortcutsWindow onClose={back} />;
  if (part === "news") return <NewsWindow onClose={back} />;
  if (identity.status !== "signed-in") {
    const reader = identity.status === "loading" ? "unread" : null;
    return <SettingsMenu player={reader} match={match} open={setPart} onClose={onClose} />;
  }
  return <PlayerSettings session={identity.session} part={part} match={match} open={setPart} onClose={onClose} />;
};

const PlayerSettings = ({
  session,
  part,
  match,
  open,
  onClose,
}: {
  session: Session;
  part: Exclude<SettingsPart, PartForAnyone> | "menu";
  match: SettingsMatch | undefined;
  open: (part: SettingsPart | "menu") => void;
  onClose: () => void;
}) => {
  const { user } = session;
  const methods = useSignInMethods(user);
  const devices = useDevices();
  const alerts = useAlertSettings();
  const { data: account } = useRealmsPlayer();
  const name = useOwnName();
  const back = () => open("menu");
  switch (part) {
    case "menu": {
      const player = playerOf(session, name, account ?? null, { methods, devices, alerts });
      return <SettingsMenu player={player} match={match} open={open} onClose={onClose} />;
    }
    case "name":
      return (
        <ProfileWindow
          title={words.profile.name}
          user={user}
          onSaved={() => {
            back();
            void useIdentitySessionStore.getState().refresh();
          }}
          onClose={back}
        />
      );
    case "sign-in":
      return <SignInMethodsWindow methods={methods} email={user.email} onClose={back} />;
    case "alerts":
      return <AlertsWindow alerts={alerts} onClose={back} />;
    case "devices":
      return <DevicesWindow view={devices} onClose={back} />;
    case "sign-out":
      return <SignOutWindow onKeep={back} />;
    case "deletion":
      return <DeletionWindow email={user.email} onClose={back} />;
  }
};

const playerOf = (
  session: Session,
  name: string,
  account: string | null,
  { methods, devices, alerts }: { methods: readonly SignInMethod[]; devices: DevicesView; alerts: AlertSettings },
): SettingsPlayer => ({
  name,
  portraitUrl: playerPortraitUrl(account, session.user.image) ?? null,
  methods,
  deviceCount: devices.devices?.length ?? null,
  alerts,
});

const SettingsMenu = ({
  player,
  match,
  open,
  onClose,
}: {
  player: SettingsPlayer | "unread" | null;
  match: SettingsMatch | undefined;
  open: (part: SettingsPart) => void;
  onClose: () => void;
}) => {
  const signIn = useRequestSignIn();
  const hasAbout = useHudNavForm() === "desktop";
  const { offered, install } = useInstall();
  const newsRead = useNewestNoteRead();
  useSmallWindow(
    settingsMenu({
      player,
      hasLinks: match !== undefined || !hasAbout,
      hasShortcuts: match !== undefined && !isCoarsePointer(),
      newsUnread: !newsRead,
      signIn: () => signIn(),
      open,
      openGuide: () => openInNewTab(match?.guide ?? DOCS_ADDRESS),
      openText: openInNewTab,
      install: offered ? () => void install() : null,
      leaveGame: match?.leave,
      close: onClose,
    }),
  );
  return null;
};

const SignOutWindow = ({ onKeep }: { onKeep: () => void }) => {
  useSmallWindow(
    questionWindow({
      title: words.profile.signOutAsk,
      line: words.profile.signOutCost,
      verb: words.profile.signOut,
      kind: "secondary",
      keep: onKeep,
      act: () => void signOutIdentitySession().catch(reportSignOutFailure),
    }),
  );
  return null;
};

const reportSignOutFailure = (cause: unknown) =>
  console.error("identity_sign_out_failed", { error: cause instanceof Error ? cause.message : cause });
