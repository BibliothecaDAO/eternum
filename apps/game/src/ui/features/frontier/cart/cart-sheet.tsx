import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { words } from "@/ui/design-system/kit/words";
import type { NativeRows, RealmCart } from "@bibliothecadao/eternum/game-client";
import { useEffect } from "react";

import { useFrameSheet } from "../use-frame-sheet";
import { cartSheet } from "./cart-screen";
import { useRealmCart } from "./use-realm-cart";

export const CartSheet = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const cart = useRealmCart(realm);
  const gone = cart === null;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  return cart && <WaitingCart cart={cart} onClose={onClose} />;
};

const WaitingCart = ({ cart, onClose }: { cart: RealmCart; onClose: () => void }) => {
  const now = useNowSeconds();
  useFrameSheet({
    label: words.cart.title,
    close: onClose,
    build: (space) => cartSheet(cart, cart.lostAt - now, onClose, space),
  });
  return null;
};
