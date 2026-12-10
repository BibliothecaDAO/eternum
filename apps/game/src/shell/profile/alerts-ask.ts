import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useInstall } from "@/pwa/install-state";
import { create } from "zustand";
import { useStandingPrompt } from "../standing-prompts";
import { useAlertSettings } from "./alert-settings";
import { useThisDevice } from "./this-device";

type AlertsAsk = { kind: "remind" | "install"; act: () => void } | null;

const useAlertsAsk = (): AlertsAsk => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const device = useThisDevice(owner);
  const { install } = useInstall();
  if (!owner) return null;
  if (device.state === "install") return { kind: "install", act: () => void install() };
  if (device.state === "off") return { kind: "remind", act: () => void device.toggle() };
  return null;
};

export type AlertsPopupAsk = { kind: "remind" | "install"; act: () => void; notNow: () => void };

const useAskPopup = (prompt: "alerts-popup" | "attack-alerts", due: boolean): AlertsPopupAsk | null => {
  const ask = useAlertsAsk();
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
