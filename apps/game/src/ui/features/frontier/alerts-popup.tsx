import { alertGroups } from "@/shell/profile/alert-settings";
import { type AlertsPopupAsk, useAlertsPopup, useAttackAlertsPopup } from "@/shell/profile/alerts-ask";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import { StandingPopupCard } from "./standing-popup-card";

export const AlertsPopup = ({ clear }: { clear: boolean }) => {
  const ask = useAlertsPopup(clear);
  return ask && <AlertsPopupCard ask={ask} reason="calm" />;
};

export const AttackAlertsPopup = ({ clear }: { clear: boolean }) => {
  const ask = useAttackAlertsPopup(clear);
  return ask && <AlertsPopupCard ask={ask} reason="attack" />;
};

const ASK_WORDS = {
  calm: {
    title: words.alertsPopup.title,
    line: words.alertsPopup.brings(alertGroups({}).map((group) => group.label)),
    prompt: "alerts-popup",
  },
  attack: { title: words.attackAlertsAsk.title, line: words.attackAlertsAsk.line, prompt: "attack-alerts" },
} as const;

export const AlertsPopupCard = ({ ask, reason }: { ask: AlertsPopupAsk; reason: keyof typeof ASK_WORDS }) => {
  const install = ask.kind === "install";
  const said = ASK_WORDS[reason];
  return (
    <StandingPopupCard
      prompt={said.prompt}
      title={said.title}
      painting="frontier-mist"
      focus="center 62%"
      medal="notifications"
      close={ask.notNow}
      lines={
        <>
          <span>{said.line}</span>
          {install && <span className="standing-popup__note">{words.alertsPopup.install}</span>}
        </>
      }
      action={
        <HudButton kind="primary" icon={install ? "download" : "notifications"} onClick={ask.act}>
          {install ? words.addToHomeScreen : words.alertsPopup.turnOn}
        </HudButton>
      }
    />
  );
};
