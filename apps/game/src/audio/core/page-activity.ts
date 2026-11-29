const PAGE_ACTIVITY_EVENTS = ["pointerdown", "keydown", "online"] as const;

export const whenPageActsAgain = (callback: () => void): (() => void) => {
  const stop = () => PAGE_ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, onActivity));
  const onActivity = () => {
    stop();
    callback();
  };
  PAGE_ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, onActivity));
  return stop;
};
