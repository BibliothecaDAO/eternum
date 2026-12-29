import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { advanceLoadingProgress } from "@/game-entry/loading-progress";
import { type AccountStatePromptView, useAccountStatePrompt } from "@/shell/account-state";
import { useWallClockSeconds } from "@/shell/use-now";
import { button, read } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { clockLine } from "@/ui/design-system/kit/clock-line";
import { words } from "@/ui/design-system/kit/words";
import type { DoorwayView } from "@/ui/features/game-entry/doorway/doorway-view";

import { HOME_PATH } from "../places-route";
import { DevicesWindow } from "../windows/devices-window";
import { windowBanner, type SmallWindow, smallWindow } from "../windows/small-window";
import { useDevices } from "../windows/use-devices";
import { useSmallWindow } from "../windows/window-slot";
import { useIsHeldAtTheGate } from "./crossing";

interface GateWays {
  retry: () => void;
  openRealm?: () => void;
  signIn: () => void;
  watch?: () => void;
  results: (() => void) | null;
  devices: () => void;
  removed: AccountStatePromptView | null;
  leave: () => void;
}

const { doorway } = words;
const big = (
  word: string,
  icon: Parameters<typeof iconUrl>[0],
  press: () => void,
  kind: "primary" | "secondary",
): UiBox => button(word, press, { kind, iconUrl: iconUrl(icon) });

const waysOutOf = ({ actions, pending }: AccountStatePromptView): UiBox[] =>
  actions.flatMap((action) =>
    "press" in action
      ? [
          button(action.label, action.press, {
            kind: "primary",
            iconUrl: iconUrl("person"),
            busy: pending ? action.label : undefined,
          }),
        ]
      : [],
  );

const gateHold = (
  { blocker, spectating }: Pick<DoorwayView, "blocker" | "spectating">,
  opensLine: string | null,
  ways: GateWays,
): SmallWindow | null => {
  const hold = (title: string, line: string | null, ...actions: UiBox[]) =>
    smallWindow({
      banner: blocker ? windowBanner("dawn-gate", "realm") : windowBanner("eternum-restoration", "victory"),
      title,
      close: ways.leave,
      body: () => [line !== null && read(line)],
      actions,
    });
  const retry = (kind: "primary" | "secondary") => big(words.tryAgain, "refresh", ways.retry, kind);
  switch (blocker?.kind) {
    case "sign-in":
      return hold(words.app.signIn, doorway.signInToPlay, big(words.app.signIn, "person", ways.signIn, "primary"));
    case "waiting":
      return hold(
        words.app.play,
        [doorway.notStarted, opensLine].filter(Boolean).join(" "),
        button(words.launcherVictory.home, ways.leave),
      );
    case "no-seat":
      return hold(doorway.entering, doorway.noSeat, big(words.app.watch, "eye", ways.watch ?? ways.leave, "primary"));
    case "retry":
      return blocker.openRealm && ways.openRealm
        ? hold(
            doorway.entering,
            blocker.line,
            retry("secondary"),
            big(doorway.openRealm, "realm", ways.openRealm, "primary"),
          )
        : hold(doorway.entering, blocker.line, retry("primary"));
    case "refused":
      return hold(doorway.entering, blocker.line, button(words.launcherVictory.home, ways.leave));
    case "devices":
      return hold(doorway.entering, doorway.deviceLimit, big(doorway.removeDevice, "monitor", ways.devices, "primary"));
    case "removed":
      return (
        ways.removed && hold(doorway.entering, ways.removed.error ?? ways.removed.line, ...waysOutOf(ways.removed))
      );
  }
  if (spectating !== "results") return null;
  return hold(doorway.ended, null, big(words.app.results, "victory", ways.results ?? ways.leave, "primary"));
};

const Shown = ({ window }: { window: SmallWindow }) => {
  useSmallWindow(window);
  return null;
};

const DevicesAtTheGate = ({ enter, onClose }: { enter: () => void; onClose: () => void }) => (
  <DevicesWindow view={useDevices(enter)} onClose={onClose} />
);

interface GateHoldProps extends Pick<GateWays, "retry" | "openRealm" | "signIn" | "watch"> {
  view: DoorwayView;
  opensAt: number | null;
  results: string | null;
}

export const GateHold = ({ view, opensAt, results, ...ways }: GateHoldProps) => {
  const navigate = useNavigate();
  const now = useWallClockSeconds();
  const removed = useAccountStatePrompt();
  const [listing, setListing] = useState(false);
  const isHeld = useIsHeldAtTheGate();
  useEffect(() => {
    advanceLoadingProgress(view.percent);
  }, [view.percent]);
  const window = gateHold(view, opensAt === null ? null : clockLine("starts", opensAt, now), {
    ...ways,
    results: results === null ? null : () => navigate(results),
    devices: () => setListing(true),
    removed,
    leave: () => navigate(HOME_PATH),
  });
  if (isHeld) return null;
  if (listing && view.blocker?.kind === "devices")
    return <DevicesAtTheGate enter={ways.retry} onClose={() => setListing(false)} />;
  return window && <Shown window={window} />;
};

export const AnotherRealm = ({ found, enter }: { found: () => void; enter: () => void }) => {
  useSmallWindow(
    smallWindow({
      banner: windowBanner("dawn-gate", "realm"),
      title: doorway.entering,
      close: enter,
      body: () => [],
      actions: [button(words.homeStep.settleAnother, found), button(words.app.enter, enter, { kind: "primary" })],
    }),
  );
  return null;
};
