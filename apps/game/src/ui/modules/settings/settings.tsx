import "./settings.css";

import { pageNavigation } from "@/utils/page-navigation";
import { words } from "@/ui/design-system/kit/words";
import { useAudio } from "@/audio";
import {
  identityClient,
  signOutIdentitySession,
  useIdentitySession,
  useIdentitySessionStore,
} from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { usePlayerProfile } from "@/hooks/use-player-profile";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import {
  HudButton,
  HudField,
  HudNotice,
  HudPortrait,
  HudSetting,
  HudSwitch,
} from "@/ui/design-system/kit/hud-elements";
import { isExplicitSpectateSession } from "@/utils/spectator-session";
import { getGuildFromPlayerAddress } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { ContractAddress } from "@bibliothecadao/types";

import { useCallback, useState } from "react";
import { LeaveGameRows, useHowToPlay } from "../leave-game-links";
import { AppSettings } from "./app-settings";
import { SettingsSection } from "./settings-section";
import { KeyboardShortcuts } from "./keyboard-shortcuts";
import { NotificationSettings } from "./notification-settings";
import { VideoSettings } from "./video-settings";
import { VolumeSliders } from "./volume-settings";

export const SETTINGS_POPOVER_ID = "settings";

export const SettingsPanel = () => {
  const [keys, setKeys] = useState(false);
  const guide = useHowToPlay();
  if (keys) return <KeyboardShortcuts />;
  return (
    <div className="ui-settings">
      <ProfileHeader />
      <VolumeSliders />
      <MuteSwitch />
      <VideoSettings />
      <div className="ui-settings__sections">
        <SettingsSection title={words.profile.notifications}>
          <NotificationSettings />
        </SettingsSection>
        <AppSettings onShowKeys={() => setKeys(true)} />
        <LeaveGameRows guide={guide} />
      </div>
      <footer className="ui-settings__foot">
        <HudButton kind="secondary" size="sm" onClick={() => pageNavigation.open("/")}>
          {words.settings.leaveGame}
        </HudButton>
        <SignOut />
      </footer>
    </div>
  );
};

const GUILD_MODELS = ["Guild", "GuildMember"] as const;

function ProfileHeader() {
  const identity = useIdentitySession();
  const address = useAccountStore((state) => state.account?.address ?? null);
  const profile = usePlayerProfile(address);
  const [editing, setEditing] = useState(false);
  const selectGuild = useCallback(
    (store: NativeFactStore) =>
      address ? (getGuildFromPlayerAddress(ContractAddress(address), store)?.name ?? null) : null,
    [address],
  );
  const guild = useNativeSelection(GUILD_MODELS, selectGuild);
  const name = profile.name;
  const spectating = isExplicitSpectateSession();
  const canRename = identity.status === "signed-in" && !spectating;
  const facts = [guild, spectating && name && words.topBar.asName(name)].filter(Boolean);
  const shownName = canRename
    ? (name ?? words.profile.chooseUsername)
    : spectating
      ? "Spectating"
      : identity.status === "loading"
        ? (name ?? "")
        : (name ?? words.topBar.notSignedIn);

  return (
    <header className="ui-settings__profile">
      {address && <HudPortrait src={playerPortraitUrl(address, profile.portrait)} label={name ?? words.player} />}
      <div className="min-w-0 flex-1">
        {editing ? (
          <UsernameForm name={name} onDone={() => setEditing(false)} />
        ) : (
          <>
            <p className="truncate text-hud-title text-hud-ink">{shownName}</p>
            <p className="truncate text-hud-label text-hud-muted">{facts.join(" · ")}</p>
          </>
        )}
      </div>
      {canRename && !editing && (
        <HudButton
          kind="secondary"
          size="sm"
          icon="edit"
          aria-label={words.profile.changeUsername}
          onClick={() => setEditing(true)}
        >
          {words.profile.name}
        </HudButton>
      )}
    </header>
  );
}

/** The username lives on the identity account; changing it here reaches players who never open the app. */
function UsernameForm({ name, onDone }: { name: string | null; onDone: () => void }) {
  const [draft, setDraft] = useState(name ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const next = draft.trim();
    if (!next || next === name) {
      onDone();
      return;
    }
    setPending(true);
    try {
      await identityClient.updateUser({ name: next });
      await useIdentitySessionStore.getState().refresh();
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : words.profile.renameFailed);
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="min-w-0 flex-1">
        <HudField
          aria-label={words.profile.username}
          autoFocus
          value={draft}
          maxLength={31}
          disabled={pending}
          onChange={setDraft}
          onKeyDown={(event) => {
            if (event.key === "Escape") onDone();
            event.stopPropagation();
          }}
        />
      </div>
      <HudButton kind="secondary" type="submit" busy={pending ? words.signIn.saving : undefined}>
        {words.profile.save}
      </HudButton>
      {error && (
        <div className="basis-full">
          <HudNotice tone="bad" line={error} />
        </div>
      )}
    </form>
  );
}

function MuteSwitch() {
  const { setMuted, audioState } = useAudio();
  return (
    <HudSetting name={words.settings.mute}>
      <HudSwitch on={audioState?.muted ?? false} label={words.settings.mute} onChange={setMuted} />
    </HudSetting>
  );
}

function SignOut() {
  const identity = useIdentitySession();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (identity.status !== "signed-in" || isExplicitSpectateSession()) return null;
  const signOut = async () => {
    setPending(true);
    setError(null);
    try {
      await signOutIdentitySession();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Sign out failed");
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <HudButton kind="secondary" size="sm" icon="exit" busy={pending ? "Signing out…" : undefined} onClick={signOut}>
        {words.profile.signOut}
      </HudButton>
      {error && <HudNotice tone="bad" line={error} />}
    </>
  );
}
