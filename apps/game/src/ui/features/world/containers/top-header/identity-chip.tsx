import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import { identityUsername, IDENTITY_POPOVER_ID, useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { accountFailureLine, isAccountStatePrompt } from "@/hooks/context/gameplay-account-sync";
import { AccountStatePrompt } from "@/shell/account-state";
import { useRealmsPlayer } from "@/shell/herald";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { useFactView } from "@/hooks/use-fact-view";
import { usePlayers } from "@/hooks/use-player-profile";
import { gameStructuresView } from "@/sync/fact-views";
import { buildEntryHref } from "@/play/navigation/play-route";
import { getActiveGame } from "@/runtime/world";
import { HudButton, HudPill } from "@/ui/design-system/kit/hud-elements";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { Popover } from "@/ui/design-system/molecules/popover";
import { isExplicitSpectateSession } from "@/utils/spectator-session";
import { ContractAddress } from "@bibliothecadao/types";

import { type ReactNode, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  countOwnedStructures,
  type IdentityChipState,
  NO_OWNED_STRUCTURES,
  resolveIdentityChipState,
} from "./identity-chip-state";
import { LEADERBOARD_POPOVER_ID, LeaderboardSurface } from "@/ui/features/social/components/social-board";
import { useSocialStore } from "@/ui/features/social/components/use-social-store";
import { words } from "@/ui/design-system/kit/words";

export const useIdentityChipState = (): IdentityChipState => {
  const identity = useIdentitySession();
  const gameplayAddress = useAccountStore((state) => state.account?.address ?? null);
  const provisioningError = useAccountStore((state) => state.provisioningError);
  const players = usePlayers();
  const structures = useFactView(gameStructuresView);
  // The player's account is known from the session alone, before (or without) joining it on this shard: a spectator
  // who owns realms here is counted as their owner, and offered Play.
  const { data: player } = useRealmsPlayer();

  return useMemo(() => {
    const owner = player ? ContractAddress(player) : null;
    const identityName = identity.status === "signed-in" ? identityUsername(identity.session) : null;
    return resolveIdentityChipState({
      isExplicitSpectateSession: isExplicitSpectateSession(),
      identity: { status: identity.status, name: identityName },
      gameplayAccount: { address: gameplayAddress, provisioningError },
      playerName: owner === null ? null : (players.find((player) => player.address === owner)?.name ?? null),
      owned: owner === null ? NO_OWNED_STRUCTURES : countOwnedStructures(structures, owner),
    });
  }, [gameplayAddress, identity, player, players, provisioningError, structures]);
};

/**
 * What a mode whose players are ranked over a season (Frontier) puts in the chip in place of the game's points goal:
 * the player's place on the season's board, and the way to that board.
 */
type SeasonGoal = { rank: string | null; onOpen: () => void };

/**
 * Player identity opens the leaderboard (or, given a `season`, the season's board), a session without a name opens the
 * sign-in flow's name step; other states keep their sign-in surface.
 */
export const IdentityChip = ({ compact = false, season }: { compact?: boolean; season?: SeasonGoal }) => {
  const state = useIdentityChipState();
  const popoverId = state.kind === "player" ? LEADERBOARD_POPOVER_ID : IDENTITY_POPOVER_ID;
  const isOpen = usePopoverStore((popovers) => popovers.openId === popoverId);

  if (state.kind === "loading") {
    return (
      <HudPill
        label={words.accountWaiting}
        data-state="unknown"
        aria-busy="true"
        className={cn("pointer-events-none min-w-0 max-w-full whitespace-nowrap", compact && "gap-1.5 px-2")}
      >
        {[<span key="loading" className="ui-skeleton block w-16" aria-hidden="true" />]}
      </HudPill>
    );
  }
  if (state.kind === "player" && season) return <SeasonChip name={state.name} season={season} />;
  if (state.kind === "player") return <PlayerChipTrigger state={state} isOpen={isOpen} compact={compact} />;
  const readings = compact ? [<CompactState key="state" kind={state.kind} />] : stateReadings(state);
  if (state.kind === "unnamed") {
    return (
      <IdentityChipTrigger
        state={state}
        isOpen={isOpen}
        compact={compact}
        label={words.topBar.account}
        readings={readings}
      />
    );
  }
  return (
    <Popover
      id={popoverId}
      ariaLabel={words.topBar.account}
      trigger={
        <IdentityChipTrigger
          state={state}
          isOpen={isOpen}
          compact={compact}
          label={words.topBar.account}
          readings={readings}
        />
      }
    >
      <IdentityChipPanelBody state={state} />
    </Popover>
  );
};

/** A season's player's chip: their name and place on the season's board, which it opens. */
const SeasonChip = ({ name, season }: { name: string; season: SeasonGoal }) => (
  <HudPill
    label={season.rank ? `${name}, ${words.seasonWord} ${season.rank}` : `${name}, ${words.seasonWord}`}
    onPress={season.onOpen}
    className="pointer-events-auto min-w-0 max-w-full whitespace-nowrap"
  >
    {[
      <span key="name" className="flex items-center gap-1.5">
        <SemanticIcon name="guild" alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
        <span className="max-w-36 truncate">{name}</span>
      </span>,
      ...(season.rank ? [<span key="rank">{season.rank}</span>] : []),
    ]}
  </HudPill>
);

const PlayerChipTrigger = (props: {
  state: Extract<IdentityChipState, { kind: "player" }>;
  isOpen: boolean;
  compact: boolean;
}) => {
  const readings = playerReadings(props.state.name);
  return (
    <IdentityChipTrigger
      {...props}
      label={props.state.name}
      readings={props.compact ? [<CompactPlayer key="player" state={props.state} />] : readings}
    />
  );
};

const IdentityChipTrigger = ({
  state,
  isOpen,
  compact,
  label,
  readings,
}: {
  state: IdentityChipState;
  isOpen: boolean;
  compact: boolean;
  label: string;
  readings: readonly ReactNode[];
}) => {
  const togglePopover = usePopoverStore((popovers) => popovers.toggle);
  const requestSignIn = useRequestSignIn();

  return (
    <HudPill
      label={label}
      aria-expanded={isOpen}
      onPress={() => {
        if (state.kind === "unnamed") {
          requestSignIn();
        } else if (state.kind === "player") {
          useSocialStore.setState({ isExpanded: false });
          if (isOpen) usePopoverStore.getState().close(LEADERBOARD_POPOVER_ID);
          else usePopoverStore.getState().openSurface({ id: LEADERBOARD_POPOVER_ID, content: <LeaderboardSurface /> });
        } else {
          togglePopover(IDENTITY_POPOVER_ID);
        }
      }}
      className={cn("pointer-events-auto min-w-0 max-w-full whitespace-nowrap", compact && "gap-1.5 px-2")}
    >
      {readings}
    </HudPill>
  );
};

const CompactPlayer = ({ state }: { state: Extract<IdentityChipState, { kind: "player" }> }) => (
  <span className="flex min-w-0 items-center gap-1.5">
    <span className="min-w-0 truncate">{state.name}</span>
  </span>
);

const CompactState = ({ kind }: { kind: Exclude<IdentityChipState["kind"], "player" | "loading"> }) => (
  <span className="flex min-w-0 items-center gap-1.5">
    <SemanticIcon name={kind === "connecting" ? "refresh" : "eye"} aria-hidden="true" className="h-4 w-4 shrink-0" />
    <span className="truncate">{compactLabel(kind)}</span>
  </span>
);

/** A spectator's, a signed-out viewer's or a connecting player's readings. */
const stateReadings = (state: Exclude<IdentityChipState, { kind: "player" | "loading" }>): ReactNode[] => {
  switch (state.kind) {
    case "spectating":
      return [
        <span key="what" className="flex items-center gap-1.5">
          <SemanticIcon name="eye" className="h-3.5 w-3.5" aria-hidden="true" />
          {compactLabel("spectating")}
        </span>,
        ...(state.name
          ? [
              <span key="as" className="max-w-36 truncate">
                {words.topBar.asName(state.name)}
              </span>,
            ]
          : []),
      ];
    case "unnamed":
      return [<span key="what">{words.topBar.chooseName}</span>];
    case "signed-out":
      return [
        <span key="what" className="flex items-center gap-1.5">
          <SemanticIcon name="eye" className="h-3.5 w-3.5" aria-hidden="true" />
          {words.topBar.notSignedIn}
        </span>,
        <span key="only" className="text-hud-muted">
          {words.topBar.viewOnly}
        </span>,
      ];
    case "connecting":
      return [
        <span key="what" className="flex items-center gap-1.5">
          <SemanticIcon name="refresh" className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {words.topBar.connecting}
        </span>,
        ...(state.name
          ? [
              <span key="as" className="max-w-36 truncate">
                {state.name}
              </span>,
            ]
          : []),
      ];
  }
};

export const playerReadings = (name: string) => [
  <span key="name" className="flex items-center gap-1.5">
    <SemanticIcon name="guild" alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
    <span className="max-w-36 truncate">{name}</span>
  </span>,
];

export const compactLabel = (kind: Exclude<IdentityChipState["kind"], "player" | "loading">): string => {
  switch (kind) {
    case "spectating":
      return words.topBar.spectatingLine.replace(/[.。]$/u, "");
    case "connecting":
      return words.topBar.connecting;
    case "unnamed":
      return words.topBar.chooseName;
    case "signed-out":
      return words.signInWord;
  }
};

const IdentityChipPanelBody = ({
  state,
}: {
  state: Exclude<IdentityChipState, { kind: "player" | "unnamed" | "loading" }>;
}) => {
  switch (state.kind) {
    case "signed-out":
      return <SignInSurface>{words.topBar.viewOnlyLine}</SignInSurface>;
    case "connecting":
      return (
        <div className="flex flex-col gap-1">
          <span className="text-hud-title text-hud-ink">{state.name ?? words.topBar.signingIn}</span>
          <span className="text-hud-body text-hud-ink">{words.topBar.preparing}</span>
          {isAccountStatePrompt(state.error) ? (
            <AccountStatePrompt />
          ) : (
            state.error && <span className="text-hud-label text-hud-bad">{accountFailureLine(state.error)}</span>
          )}
        </div>
      );
    case "spectating":
      return <SpectatingPanel state={state} />;
  }
};

/** Signing in leaves the game for the one sign-in flow, which brings the player back to this game and view. */
const SignInSurface = ({ children }: { children: React.ReactNode }) => {
  const requestSignIn = useRequestSignIn();
  return (
    <div className="flex flex-col gap-3">
      <span className="text-hud-body text-hud-ink">{children}</span>
      <HudButton kind="primary" onClick={() => requestSignIn()}>
        {words.signInWord}
      </HudButton>
    </div>
  );
};

const SpectatingPanel = ({ state }: { state: Extract<IdentityChipState, { kind: "spectating" }> }) => {
  const enterAsPlayer = useEnterActiveGameAsPlayer();

  if (state.name === null) {
    return <SignInSurface>{words.topBar.spectatingLine}</SignInSurface>;
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="text-hud-title text-hud-ink">{state.name}</span>
      <span className="text-hud-body text-hud-ink">{words.topBar.spectatingGame}</span>
      {state.canPlay ? (
        <HudButton kind="primary" onClick={enterAsPlayer}>
          {words.topBar.play}
        </HudButton>
      ) : (
        <span className="text-hud-body text-hud-muted">{words.topBar.noRealmHere}</span>
      )}
    </div>
  );
};

/** Re-enters the active game in play intent: its entry takes the booted game over without the spectate flag. */
export const useEnterActiveGameAsPlayer = () => {
  const navigate = useNavigate();

  return useCallback(() => {
    const world = getActiveGame();
    if (!world) return;
    navigate(buildEntryHref({ chainId: world.chainId, gameId: world.gameId }));
  }, [navigate]);
};
