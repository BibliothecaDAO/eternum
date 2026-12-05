import { kindsAtLevel } from "@bibliothecadao/notifications";
import { ASKED_LEVEL, type AlertsPopupAsk, useAlertsPopup } from "@/shell/profile/alerts-ask";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { ADD_TO_HOME_SCREEN, ALERTS_POPUP } from "@/ui/design-system/kit/words";

import { StandingPopupCard } from "./standing-popup-card";

/** The popup that asks for alerts, over the player's own map once `clear` (useAlertsPopup says when it opens). */
export const AlertsPopup = ({ clear }: { clear: boolean }) => {
  const ask = useAlertsPopup(clear);
  return ask && <AlertsPopupCard ask={ask} />;
};

/**
 * The popup's card over the dimmed map: a painting with the bell, what this device would get (the kinds the asked level
 * pushes, from the kinds table), then Not now and the one verb. An iPhone's browser is told to install first. It opens
 * in the HUD's modal layer (HudModalLayer), which holds the keyboard in the card and the screen inert behind it; a
 * press beside it, Escape and the system back are its Not now.
 */
export const AlertsPopupCard = ({ ask }: { ask: AlertsPopupAsk }) => {
  const install = ask.kind === "install";
  return (
    <StandingPopupCard
      prompt="alerts-popup"
      title={ALERTS_POPUP.title}
      painting="frontier-mist"
      focus="center 62%"
      medal="notifications"
      notNow={ask.notNow}
      lines={
        <>
          <span>{ALERTS_POPUP.brings(kindsAtLevel(ASKED_LEVEL))}</span>
          {install && <span className="standing-popup__note">{ALERTS_POPUP.install}</span>}
        </>
      }
      action={
        <HudButton kind="primary" icon={install ? "download" : "notifications"} onClick={ask.act}>
          {install ? ADD_TO_HOME_SCREEN : ALERTS_POPUP.turnOn}
        </HudButton>
      }
    />
  );
};
