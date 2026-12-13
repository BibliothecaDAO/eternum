const LOOKALIKES: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a" };

const SLUR = /^(?:n+i+g{2,}(?:e+r+|a+h*|u+h+)|k+y+k+e+|f+a+g{2,}o+t+)s*$/;

const foldedWords = (text: string): string[] =>
  (
    text
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).map((word) => word.replace(/[0134]/g, (digit) => LOOKALIKES[digit]!));

export const holdsSlur = (said: unknown): boolean => {
  if (typeof said === "string") return foldedWords(said).some((word) => SLUR.test(word));
  return typeof said === "object" && said !== null && Object.entries(said).flat().some(holdsSlur);
};
