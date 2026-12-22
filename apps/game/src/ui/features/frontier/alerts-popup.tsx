import { alertGroups } from "@/shell/profile/alert-settings";
import { type AlertsPopupAsk, useAlertsPopup, useAttackAlertsPopup } from "@/shell/profile/alerts-ask";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "@/launcher/windows/message-card";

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
    <MessageCard
      name={said.prompt}
      title={said.title}
      painting="frontier-mist"
      focus={[0.5, 0.62]}
      medal="notifications"
      close={ask.notNow}
      lines={[{ text: said.line }, ...(install ? [{ text: words.alertsPopup.install, strong: true }] : [])]}
      action={{
        label: install ? words.addToHomeScreen : words.alertsPopup.turnOn,
        icon: install ? "download" : "notifications",
        press: ask.act,
      }}
    />
  );
};
