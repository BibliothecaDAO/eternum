export const toPaddedFeltAddress = (address: string | null | undefined): string | null => {
  if (!address) return null;
  try {
    return `0x${BigInt(address).toString(16).padStart(64, "0")}`;
  } catch {
    return null;
  }
};
