import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useNotificationPreferences } from "@/hooks/use-notification-preferences";
import { type ThisDeviceState, useThisDevice } from "@/shell/profile/this-device";
import { words } from "@/ui/design-system/kit/words";
import { pushesKind } from "@bibliothecadao/notifications";
import { useState } from "react";

import { seeLine } from "./opening-store";

/** The moment the offer is recorded under, in the account's told lines: its own once-only response. */
export const SITE_ALERT_OFFER = "site-alert";

/** What turning the alert on came to: delivering, or what stood in its way. */
type AlertOutcome = "on" | "preferences" | "device" | "blocked" | "install" | "unavailable";

export async function turnOnSiteAlert(input: {
  carried: boolean;
  carry: () => Promise<boolean>;
  device: { state: ThisDeviceState; toggle: () => Promise<ThisDeviceState> };
}): Promise<AlertOutcome> {
  if (!input.carried && !(await input.carry())) return "preferences";
  const { state } = input.device;
  if (state === "on") return "on";
  if (state === "install" || state === "blocked" || state === "unavailable") return state;
  if (state === "saving") return "device";
  const settled = await input.device.toggle();
  if (settled === "on") return "on";
  return settled === "blocked" || settled === "install" || settled === "unavailable" ? settled : "device";
}

export interface SiteAlertOffer {
  line: string;
  accept: string;
  decline: string;
  /** Why the last try did not turn the alert on; the offer stays until the player answers it. */
  problem: string | null;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * The first Deep entry's offer to turn the site alert on, outside the weekly prompt: made once, to a signed-in player
 * whose account has its preferences, and kept until the player answers it, whether or not any explanatory line shows.
 * Accepting is an answer only once the alert is on; declining records it without changing the account's preferences.
 */
export function useSiteAlertOffer(due: boolean): SiteAlertOffer | undefined {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const preferences = useNotificationPreferences(owner);
  const device = useThisDevice(owner);
  const [problem, setProblem] = useState<AlertOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const choices = preferences.saved?.choices;
  if (!due || !owner || choices === undefined) return undefined;
  const carried = pushesKind(choices, "site-vulnerable");
  if (carried && device.state === "on") return undefined;
  const carry = () => preferences.save({ ...choices, "site-vulnerable": true });
  return {
    line: words.opening.alertOffer,
    accept: problem === null ? words.opening.alertOn : words.opening.alertRetry,
    decline: words.opening.alertDecline,
    problem: problem === null || problem === "on" ? null : words.opening.alertProblem[problem],
    busy,
    onAccept: () => {
      setBusy(true);
      void turnOnSiteAlert({ carried, carry, device })
        .then((outcome) => {
          setProblem(outcome);
          if (outcome === "on") return seeLine(SITE_ALERT_OFFER);
        })
        .finally(() => setBusy(false));
    },
    onDecline: () => void seeLine(SITE_ALERT_OFFER),
  };
}
