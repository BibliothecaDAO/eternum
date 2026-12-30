import { createContext, useContext } from "react";

export const ShopOpener = createContext<(() => void) | null>(null);

export const useShopOpener = () => useContext(ShopOpener);
