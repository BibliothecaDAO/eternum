import type { Language } from "@bibliothecadao/types";
import { useLanguage, chooseLanguage } from "@/language";
import type { Session } from "@realms-world/identity";
import { useState } from "react";

import { RUNNING_BUILD } from "@/config/build-version";
import { signOutIdentitySession, useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useInstall } from "@/pwa/install-state";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { useRealmsPlayer } from "@/shell/herald";
import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { useOwnName } from "@/shell/own-name";
import { useAlertSettings } from "@/shell/profile/alert-settings";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { words } from "@/ui/design-system/kit/words";
import { useFrameSheet } from "@/ui/features/frontier/use-frame-sheet";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { isCoarsePointer } from "@/utils/pointer";

import { removalQuestion } from "./devices-window";
import { useGraphicsLines } from "./graphics-lines";
import { useProfileForm } from "./profile-window";
import { useReadingOver } from "./reading-over";
import {
  settingsSheet,
  type LanguageChoice,
  type SettingsAccount,
  type SettingsFold,
  type SettingsPlayer,
} from "./settings-sheet";
import { questionWindow, type SmallWindow } from "./small-window";
import { useSoundLines } from "./sound-lines";
import { useAccountDeletion } from "./use-account-deletion";
import { type DeviceView, useDevices } from "./use-devices";
import { useSignInMethods } from "./use-sign-in-methods";
import { useSmallWindow } from "./window-slot";

interface SettingsMatch {
  guide: string;
  leave: () => void;
}

interface Shown {
  open: SettingsFold | null;
  toggle: (fold: SettingsFold) => void;
  match: SettingsMatch | undefined;
  onClose: () => void;
}

export const SettingsWindow = ({
  opensAt = null,
  match,
  onClose,
}: {
  opensAt?: SettingsFold | null;
  match?: SettingsMatch;
  onClose: () => void;
}) => {
  useLanguage();
  const [open, setOpen] = useState(opensAt);
  const identity = useIdentitySession();
  const player = identity.status === "signed-in" ? identity.session.user.id : null;
  const [openedFor, setOpenedFor] = useState(player);
  if (player !== openedFor) {
    setOpenedFor(player);
    if (openedFor !== null) setOpen(null);
  }
  const toggle = (fold: SettingsFold) => setOpen((now) => (now === fold ? null : fold));
  const shown = { open, toggle, match, onClose };
  if (identity.status !== "signed-in")
    return (
      <SettingsSheet
        {...shown}
        player={identity.status === "loading" ? { retry: identity.error ? identity.retry : null } : null}
      />
    );
  return <PlayerSettings key={identity.session.user.id} {...shown} session={identity.session} />;
};

const PlayerSettings = ({ session, ...shown }: Shown & { session: Session }) => {
  const { user } = session;
  const { data: account } = useRealmsPlayer();
  const [asked, setAsked] = useState<"sign-out" | DeviceView | null>(null);
  const devices = useDevices();
  const keep = () => setAsked(null);
  const player: SettingsPlayer = {
    name: useOwnName(),
    email: user.email,
    portraitUrl: playerPortraitUrl(account ?? null, user.image) ?? null,
    profile: useProfileForm(user, null, () => void useIdentitySessionStore.getState().refresh()),
    methods: useSignInMethods(user),
    alerts: useAlertSettings(),
    devices,
    deletion: useAccountDeletion(user.email, shown.open === "deletion"),
    askRemoval: setAsked,
    askSignOut: () => setAsked("sign-out"),
  };
  if (asked === "sign-out") return <SettingsDialog asked={signOutQuestion(keep)} />;
  if (asked !== null) return <SettingsDialog asked={removalQuestion(asked, devices.remove, keep)} />;
  return <SettingsSheet {...shown} player={player} />;
};

function useLanguageChoice() {
  const [choice, setChoice] = useState<LanguageChoice>();
  const choose = async (code: Language) => {
    setChoice({ code, status: "loading" });
    try {
      await chooseLanguage(code);
      setChoice(undefined);
    } catch (error) {
      console.error("language_load_failed", error);
      setChoice({ code, status: "failed" });
    }
  };
  return { choice, choose };
}

const SettingsSheet = ({ player, open, toggle, match, onClose }: Shown & { player: SettingsAccount }) => {
  const { open: follow, reading } = useReadingOver();
  const signIn = useRequestSignIn();
  const hasAbout = useHudNavForm() === "desktop";
  const { offered, install } = useInstall();
  const sound = useSoundLines(match !== undefined);
  const graphics = useGraphicsLines();
  const language = useLanguageChoice();
  const view: Parameters<typeof settingsSheet>[0] = {
    player,
    sound,
    graphics,
    language,
    links: match || !hasAbout ? { guide: match?.guide ?? HOW_TO_PLAY_BY_MODE.frontier, open: follow } : null,
    build: RUNNING_BUILD && { ...RUNNING_BUILD, open: follow },
    hasShortcuts: match !== undefined && !isCoarsePointer(),
    open,
    toggle,
    signIn: () => signIn(),
    install: offered ? () => void install() : null,
    leaveGame: match?.leave,
    close: onClose,
  };
  return (
    <>
      {match ? <MatchSheet view={view} /> : <SettingsDialog asked={settingsSheet(view)} />}
      {reading}
    </>
  );
};

const MatchSheet = ({ view }: { view: Parameters<typeof settingsSheet>[0] }) => {
  useFrameSheet({
    label: words.profile.settings,
    close: view.close,
    size: "tall",
    build: ({ look, width, height }) =>
      settingsSheet(view, look).dialog({ width, height, phone: look.phone, seated: true }),
  });
  return null;
};

const SettingsDialog = ({ asked }: { asked: SmallWindow }) => {
  useSmallWindow(asked);
  return null;
};

const signOutQuestion = (keep: () => void): SmallWindow =>
  questionWindow({
    title: words.profile.signOutAsk,
    line: words.profile.signOutCost,
    verb: words.profile.signOut,
    kind: "secondary",
    keep,
    act: () => void signOutIdentitySession().catch(reportSignOutFailure),
  });

const reportSignOutFailure = (cause: unknown) =>
  console.error("identity_sign_out_failed", { error: cause instanceof Error ? cause.message : cause });
