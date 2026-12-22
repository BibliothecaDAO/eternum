import { readTypedNumber } from "@bibliothecadao/types";

interface AmountRange {
  min: number;
  max: number;
  decimals: boolean;
}

export const readTypedAmount = (text: string, { min, max, decimals }: AmountRange): number | null => {
  const typed = readTypedNumber(text, { whole: !decimals });
  return typed === null ? null : Math.min(Math.max(Number.isNaN(typed) ? min : typed, min), max);
};
