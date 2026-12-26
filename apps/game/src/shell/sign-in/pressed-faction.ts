import { type AspectId, aspects } from "@bibliothecadao/types";

const KEY = "realms:pressed-faction";
const LIFETIME_MS = 15 * 60_000;

export const keepPressedFaction = (aspect: AspectId, now = Date.now()): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ aspect, pressedAt: now }));
  } catch (error) {
    console.error("pressed_faction_not_kept", error);
  }
};

export const forgetPressedFaction = (): void => {
  try {
    localStorage.removeItem(KEY);
  } catch (error) {
    console.error("pressed_faction_not_forgotten", error);
  }
};

export const pressedFaction = (now = Date.now()): AspectId | null => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!(now - kept?.pressedAt < LIFETIME_MS)) return null;
    return aspects.find(({ id }) => id === kept.aspect)?.id ?? null;
  } catch (error) {
    console.error("pressed_faction_not_read", error);
    return null;
  }
};

export const takePressedFaction = (): AspectId | null => {
  const pressed = pressedFaction();
  forgetPressedFaction();
  return pressed;
};
