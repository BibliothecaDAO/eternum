import type { Session } from "@realms-world/identity";
import { useState } from "react";

import { DOCS_ADDRESS } from "@/config/app-address";
import { signOutIdentitySession, useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useInstall } from "@/pwa/install-state";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { useRealmsPlayer } from "@/shell/herald";
import { useNewestNoteRead } from "@/shell/news/newest-note";
import { useOwnName } from "@/shell/own-name";
import { useAlertSettings } from "@/shell/profile/alert-settings";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { words } from "@/ui/design-system/kit/words";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { isCoarsePointer } from "@/utils/pointer";

import { removalQuestion } from "./devices-window";
import { useGraphicsLines } from "./graphics-lines";
import { openInNewTab } from "./link-lines";
import { useReleaseNotes } from "./news-window";
import { useProfileForm } from "./profile-window";
import { settingsSheet, type SettingsFold, type SettingsPlayer } from "./settings-sheet";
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
    return <SettingsSheet {...shown} player={identity.status === "loading" ? "unread" : null} />;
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
  if (asked === "sign-out") return <Question asked={signOutQuestion(keep)} />;
  if (asked !== null) return <Question asked={removalQuestion(asked, devices.remove, keep)} />;
  return <SettingsSheet {...shown} player={player} />;
};

const SettingsSheet = ({
  player,
  open,
  toggle,
  match,
  onClose,
}: Shown & { player: SettingsPlayer | "unread" | null }) => {
  const signIn = useRequestSignIn();
  const hasAbout = useHudNavForm() === "desktop";
  const { offered, install } = useInstall();
  const sound = useSoundLines(match !== undefined);
  const graphics = useGraphicsLines();
  const news = useReleaseNotes(open === "news");
  const newsUnread = !useNewestNoteRead();
  useSmallWindow(
    settingsSheet({
      player,
      sound,
      graphics,
      news,
      newsUnread,
      links: match || !hasAbout ? { guide: match?.guide ?? DOCS_ADDRESS, open: openInNewTab } : null,
      hasShortcuts: match !== undefined && !isCoarsePointer(),
      open,
      toggle,
      signIn: () => signIn(),
      install: offered ? () => void install() : null,
      leaveGame: match?.leave,
      close: onClose,
    }),
  );
  return null;
};

const Question = ({ asked }: { asked: SmallWindow }) => {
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
