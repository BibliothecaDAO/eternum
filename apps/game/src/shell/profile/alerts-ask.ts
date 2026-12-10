import { useInstall } from "@/pwa/install-state";
import { groupOf, listedKinds, pushesKind, type NotificationKind } from "@bibliothecadao/notifications";
import { create } from "zustand";
import { useStandingPrompt } from "../standing-prompts";
import { useAlertSettings } from "./alert-settings";

type AlertsPrompt = "alerts-popup" | "attack-alerts";

type AlertsAsk = { kind: "remind" | "install"; act: () => void } | null;

const ASKED_KINDS = {
  "alerts-popup": listedKinds().filter((kind) => pushesKind({}, kind)),
  "attack-alerts": listedKinds().filter((kind) => groupOf(kind) === "attacks"),
} satisfies Record<AlertsPrompt, NotificationKind[]>;

const useAlertsAsk = (prompt: AlertsPrompt): AlertsAsk => {
  const { owner, ready, device, turnOn } = useAlertSettings();
  const { install } = useInstall();
  if (!owner || !ready) return null;
  const turnOnAsked = () => turnOn(ASKED_KINDS[prompt]);
  if (device.state === "install")
    return {
      kind: "install",
      act: () => {
        turnOnAsked();
        void install();
      },
    };
  if (device.state === "off")
    return {
      kind: "remind",
      act: () => {
        turnOnAsked();
        void device.toggle();
      },
    };
  return null;
};

export type AlertsPopupAsk = { kind: "remind" | "install"; act: () => void; notNow: () => void };

const useAskPopup = (prompt: AlertsPrompt, due: boolean): AlertsPopupAsk | null => {
  const ask = useAlertsAsk(prompt);
  const standing = useStandingPrompt(prompt, due && ask !== null);
  if (!standing.open || !ask) return null;
  return {
    kind: ask.kind,
    act: () => {
      ask.act();
      standing.close();
    },
    notNow: standing.close,
  };
};

export const useAlertsPopup = (clear: boolean) => useAskPopup("alerts-popup", clear);

export const useAttackSeen = create<{ seen: boolean; see: () => void }>((set) => ({
  seen: false,
  see: () => set({ seen: true }),
}));

export const useAttackAlertsPopup = (clear: boolean) => {
  const attacked = useAttackSeen((state) => state.seen);
  return useAskPopup("attack-alerts", clear && attacked);
};

export const useAlertsReminder = (): boolean => useAlertSettings().remind;
