export const ISLANDS_PATH = "/islands";

const PLACE_ADDRESSES: ReadonlySet<string> = new Set(["/", ISLANDS_PATH]);

export const isPlaceAddress = (pathname: string): boolean => PLACE_ADDRESSES.has(pathname);
