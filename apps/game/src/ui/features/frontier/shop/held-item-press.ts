export interface HeldItemPress {
  action: "use" | "shop";
  held: number;
}

export interface HeldItemCommands {
  useItem: boolean;
  shop: boolean;
}

export const heldItemPress = (held: number | undefined, commands: HeldItemCommands): HeldItemPress | null => {
  if (held === undefined || !commands.useItem) return null;
  if (held > 0) return { action: "use", held };
  return commands.shop ? { action: "shop", held } : null;
};
