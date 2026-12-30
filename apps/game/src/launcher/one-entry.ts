type Walk<Name> = (name: Name, isWanted: () => boolean) => Promise<void>;

export function oneEntryAtATime<Name>(walk: Walk<Name>) {
  let underway: { name: Name; arrived: Promise<void> } | null = null;

  const begin = (name: Name): Promise<void> => {
    const entry = { name, arrived: Promise.resolve() };
    const isWanted = () => underway === entry;
    underway = entry;
    entry.arrived = walk(name, isWanted).finally(() => {
      if (isWanted()) underway = null;
    });
    return entry.arrived;
  };

  return {
    enter: (name: Name): Promise<void> => (underway?.name === name ? underway.arrived : begin(name)),
    giveUp: (): void => {
      underway = null;
    },
  };
}
