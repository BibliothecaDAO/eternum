import { useNavigate } from "react-router-dom";
import { HOME_PATH } from "@/launcher/places-route";
import { IDENTITY_POPOVER_ID } from "@/hooks/context/identity-session";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { playerNamePresentation, usePlayerAspect } from "@/hooks/use-player-aspect";
import { usePlayerName } from "@/hooks/use-player-profile";
import { useAccountStatePrompt } from "@/shell/account-state";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { leaveRealmVisit, useRealmVisit } from "@/sync/active-game-client";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { realmAllegiance } from "@/ui/design-system/kit/order-emblem";
import { words } from "@/ui/design-system/kit/words";
import {
  compactLabel,
  useEnterActiveGameAsPlayer,
  useIdentityChipState,
} from "@/ui/features/world/containers/top-header/identity-chip";
import type { IdentityChipState } from "@/ui/features/world/containers/top-header/identity-chip-state";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { aspectName, sharedWords } from "@bibliothecadao/types";

import type { NamedPlayer, ViewerPanel, ViewerView, VisitView } from "./watching";

const usePlayerNamed = (player: string | bigint | undefined): NamedPlayer => {
  const reading = usePlayerName(player);
  const aspect = usePlayerAspect(player);
  if (!reading) return { name: sharedWords.unknown, aspect: null };
  return { name: reading.text, aspect: playerNamePresentation(reading, aspect, false) };
};

export const useVisitView = (
  home: NativeRows["Structure"] | null,
  visited: NativeRows["Structure"] | null,
): VisitView | null => {
  const visit = useRealmVisit();
  const player = usePlayerNamed(visit?.player);
  if (!visit) return null;
  const allegiance = visited && visited.metadata.order > 0 ? realmAllegiance(visited.metadata.order) : null;
  return {
    player,
    crest: allegiance
      ? { icon: aspectMeaning(allegiance.aspect), label: aspectName(allegiance.aspect), tip: allegiance.order?.name }
      : undefined,
    arriving: visited === null,
    leave: home ? leaveRealmVisit : undefined,
  };
};

type ViewerSeason = { rank: string | null; expanded: boolean; open: () => void } | null;

export const useViewerView = (season: ViewerSeason): ViewerView => {
  const navigate = useNavigate();
  const identity = useViewerIdentity(season);
  return { ...identity, home: () => navigate(HOME_PATH) };
};

const useViewerIdentity = (season: ViewerSeason): Omit<ViewerView, "home"> => {
  const state = useIdentityChipState();
  const requestSignIn = useRequestSignIn();
  const panelOf = useViewerPanel();
  const open = usePopoverStore((popovers) => popovers.openId === IDENTITY_POPOVER_ID);
  const toggle = usePopoverStore((popovers) => popovers.toggle);
  if (state.kind === "loading")
    return { word: words.topBar.connecting, label: words.accountWaiting, waiting: true, panel: null };
  if (state.kind === "player") {
    const rank = season?.rank ?? undefined;
    return {
      icon: "guild",
      word: state.name,
      label: season ? [state.name, [words.seasonWord, rank].filter(Boolean).join(" ")].join(", ") : state.name,
      figure: rank,
      open: season?.expanded,
      press: season?.open,
      panel: null,
    };
  }
  const word = compactLabel(state.kind);
  const icon = state.kind === "connecting" ? "refresh" : "eye";
  if (state.kind === "unnamed")
    return { icon, word, label: words.topBar.account, press: () => requestSignIn(), panel: null };
  return {
    icon,
    word,
    label: words.topBar.account,
    open,
    press: () => toggle(IDENTITY_POPOVER_ID),
    panel: open ? panelOf(state) : null,
  };
};

type PanelledState = Exclude<IdentityChipState, { kind: "player" | "unnamed" | "loading" }>;

const useViewerPanel = () => {
  const requestSignIn = useRequestSignIn();
  const enterAsPlayer = useEnterActiveGameAsPlayer();
  const account = useAccountStatePrompt();
  const close = usePopoverStore((popovers) => popovers.close);
  const signIn = { label: words.signInWord, press: () => requestSignIn() };
  const partsOf = (state: PanelledState): Omit<ViewerPanel, "close"> => {
    switch (state.kind) {
      case "signed-out":
        return { lines: [{ text: words.topBar.viewOnlyLine }], action: signIn };
      case "connecting":
        return {
          title: state.name ?? words.topBar.signingIn,
          lines: [
            { text: words.topBar.preparing },
            ...(account ? [{ text: account.line, tint: "muted" as const }] : []),
            ...errorLine(account ? account.error : state.error),
          ],
          action: account ? { ...account.actions[0]!, busy: account.pending } : undefined,
        };
      case "spectating":
        if (state.name === null) return { lines: [{ text: words.topBar.spectatingLine }], action: signIn };
        return {
          title: state.name,
          lines: [
            { text: words.topBar.spectatingGame },
            ...(state.canPlay ? [] : [{ text: words.topBar.noRealmHere, tint: "muted" as const }]),
          ],
          action: state.canPlay ? { label: words.topBar.play, press: enterAsPlayer } : undefined,
        };
    }
  };
  return (state: PanelledState): ViewerPanel => ({ ...partsOf(state), close: () => close(IDENTITY_POPOVER_ID) });
};

const errorLine = (error: string | null): ViewerPanel["lines"] => (error ? [{ text: error, tint: "bad" }] : []);
