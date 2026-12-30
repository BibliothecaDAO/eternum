const ARMY_PICKED_EVENT = "armyPickedOnMap";

export const tellArmyPickedOnMap = (entityId: number): void => {
  window.dispatchEvent(new CustomEvent<number>(ARMY_PICKED_EVENT, { detail: entityId }));
};

export const onArmyPickedOnMap = (picked: (entityId: number) => void): (() => void) => {
  const listen = (event: Event) => picked((event as CustomEvent<number>).detail);
  window.addEventListener(ARMY_PICKED_EVENT, listen);
  return () => window.removeEventListener(ARMY_PICKED_EVENT, listen);
};
