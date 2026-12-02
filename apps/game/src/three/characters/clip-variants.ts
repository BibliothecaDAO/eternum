export const clipVariantsOf = (clips: readonly string[], action: string): string[] =>
  clips.filter((clip) => clip === action || clip.startsWith(`${action}_`));

export const pickClipVariant = (
  clips: readonly string[],
  action: string,
  random: () => number = Math.random,
): string | null => {
  const variants = clipVariantsOf(clips, action);
  return variants.length > 0 ? variants[Math.min(variants.length - 1, Math.floor(random() * variants.length))] : null;
};
