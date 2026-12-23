import type { FragmentSpendCommand, GameClient } from "@bibliothecadao/eternum";
import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";

import type { sendGameOrder } from "../game-order";
import type { ShopGameRef } from "./fragment-payment";

type ShopCalls = GameClient["setup"]["systemCalls"];
type Signer = Parameters<Parameters<typeof sendGameOrder>[3]>[1];

export type ShopOrderCall = (systemCalls: ShopCalls, signer: Signer) => Promise<unknown>;

export type SendShopOrder = (order: ShopOrderCall, retrying: boolean) => Promise<void>;

export interface ShopHoldings {
  readonly seal: boolean;
  readonly welcome: boolean;
  readonly fragments: number | null;
  readonly items: Readonly<Record<ShopItemKind, number>> | null;
  readonly sold: ReadonlySet<FragmentSpendCommand>;
}

export interface FragmentTill {
  readonly game: ShopGameRef | null;
  readonly owner: string;
  readonly holdings: ShopHoldings;
  readonly send: SendShopOrder;
}
