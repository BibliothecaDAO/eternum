import "./shop-confirm.css";

import type { ComponentType, ReactNode } from "react";
import { bundleForFragments } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_PRICE,
  type ShopItemKind,
} from "@bibliothecadao/eternum/game-client";

import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import type { DirectPurchaseTarget } from "@/shell/shop/fragments-route";
import { SEAL_ART_URL, shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

import type { OfferPrice } from "./shop-offers";

const SEAL_FRAGMENTS = nativeFragmentConstants.SEAL_FRAGMENTS;

export const SEAL_CALL_WORDS = {
  buy_seal: { busy: SHOP_WORDS.getting, failed: SHOP_WORDS.passFailed },
  buy_gift_seal: { busy: SHOP_WORDS.gifting, failed: SHOP_WORDS.giftFailed },
} satisfies Record<SealCall, { busy: string; failed: string }>;

export type SealFor = "me" | "gift";

interface SealSale {
  readonly target: DirectPurchaseTarget;
  readonly spend: (() => unknown) | null;
  readonly dollars: boolean;
  readonly busy: string | null;
}

type SealSales = Record<SealFor, SealSale | null>;

export const NO_SEAL_SALES: SealSales = { me: null, gift: null };

export const sealSales = ({
  held,
  me,
  gift,
  dollars,
}: {
  held: boolean;
  me: Pick<SealSale, "spend" | "busy">;
  gift: Pick<SealSale, "spend" | "busy">;
  dollars: boolean;
}): SealSales => ({
  me: held ? null : soldSeal({ ...me, target: { kind: "seal" }, dollars }),
  gift: soldSeal({ ...gift, target: { kind: "seal", gift: true }, dollars }),
});

const soldSeal = (sale: SealSale): SealSale | null => (sale.spend || sale.dollars ? sale : null);

export const firstSealFor = (sales: SealSales): SealFor => (sales.me ? "me" : "gift");

export const sealPrices = (sale: SealSale): OfferPrice[] => [
  ...(sale.spend ? [{ fragments: SEAL_FRAGMENTS }] : []),
  ...(sale.dollars ? [{ dollars: SEAL_PRICE_CENTS }] : []),
];

interface ConfirmFrameProps {
  readonly question: string;
  readonly pay: ShopPay;
  readonly onPay: () => unknown;
  readonly onCancel: () => void;
  readonly children: ReactNode;
}

interface SealChoiceProps {
  readonly label: string;
  readonly tabs: readonly { key: SealFor; label: string }[];
  readonly value: SealFor;
  readonly onChange: (sealFor: SealFor) => void;
}

export interface ShopConfirmSurface {
  readonly Frame: ComponentType<ConfirmFrameProps>;
  readonly SealChoice: ComponentType<SealChoiceProps>;
  readonly Line: ComponentType<{ readonly line: string }>;
  readonly OtherPay: ComponentType<{ readonly pay: ShopPay }>;
}

interface ShopPay {
  readonly kind: "fragments" | "dollars";
  readonly verb: string;
  readonly disabled: boolean;
  readonly busy?: string;
  readonly onPay: () => unknown;
}

interface ShopPayer {
  readonly surface: ShopConfirmSurface;
  readonly fragments: number;
  readonly webCheckout: boolean;
  readonly onDone: () => void;
}

export const SealConfirm = ({
  sales,
  sealFor,
  onSealFor,
  onCheckout,
  ...payer
}: ShopPayer & {
  sales: SealSales;
  sealFor: SealFor;
  onSealFor: (sealFor: SealFor) => void;
  onCheckout: (target: DirectPurchaseTarget) => void;
}) => {
  const sale = sales[sealFor];
  const { SealChoice } = payer.surface;
  if (!sale) return null;
  return (
    <PayConfirm
      {...payer}
      question={sealFor === "gift" ? SHOP_WORDS.giftPass : SHOP_WORDS.pass}
      art={<img className="shop-offers__checkout-art" src={SEAL_ART_URL} alt="" />}
      note={sealFor === "gift" ? SHOP_WORDS.giftNote : null}
      price={SEAL_FRAGMENTS}
      pays={sealPays(sale, payer.fragments, () => {
        payer.onDone();
        onCheckout(sale.target);
      })}
    >
      {sales.me && sales.gift && (
        <SealChoice
          label={SHOP_WORDS.pass}
          tabs={[
            { key: "me", label: SHOP_WORDS.forMe },
            { key: "gift", label: SHOP_WORDS.asGift },
          ]}
          value={sealFor}
          onChange={onSealFor}
        />
      )}
    </PayConfirm>
  );
};

export const ItemConfirm = ({
  item,
  onBuyItem,
  ...payer
}: ShopPayer & { item: ShopItemKind; onBuyItem: (kind: ShopItemKind) => unknown }) => (
  <PayConfirm
    {...payer}
    question={SHOP_WORDS.items[item].name}
    art={<Icon name={shopItemMeaning(item)} size={112} />}
    note={null}
    price={SHOP_ITEM_PRICE[item]}
    pays={[fragmentPay(SHOP_ITEM_PRICE[item], payer.fragments, () => onBuyItem(item))]}
  />
);

const fragmentPay = (price: number, fragments: number, onPay: () => unknown, busy?: string): ShopPay => ({
  kind: "fragments",
  verb: SHOP_WORDS.payFragments(price),
  disabled: fragments < price,
  busy,
  onPay,
});

const sealPays = (sale: SealSale, fragments: number, onDollars: () => void): readonly ShopPay[] => [
  ...(sale.spend ? [fragmentPay(SEAL_FRAGMENTS, fragments, sale.spend, sale.busy ?? undefined)] : []),
  ...(sale.dollars
    ? [
        {
          kind: "dollars" as const,
          verb: FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS),
          disabled: sale.busy !== null,
          onPay: onDollars,
        },
      ]
    : []),
];

const PayConfirm = ({
  surface: { Frame, Line, OtherPay },
  question,
  art,
  note,
  price,
  pays,
  fragments,
  webCheckout,
  onDone,
  children,
}: ShopPayer & {
  question: string;
  art: ReactNode;
  note: string | null;
  price: number;
  pays: readonly ShopPay[];
  children?: ReactNode;
}) => {
  const [main, ...others] = dollarsFirst(pays).map((pay) => closingOnPay(pay, onDone));
  if (!main) return null;
  const spendsFragments = pays.some(({ kind }) => kind === "fragments");
  const shortLine = spendsFragments && webCheckout ? fragmentsShortLine(price, fragments) : null;
  return (
    <Frame question={question} pay={main} onPay={main.onPay} onCancel={onDone}>
      <span className="shop-confirm-art">{art}</span>
      {children}
      {note && <Line line={note} />}
      {shortLine && (
        <span data-shop-short="">
          <Line line={shortLine} />
        </span>
      )}
      {others.map((pay) => (
        <OtherPay key={pay.kind} pay={pay} />
      ))}
    </Frame>
  );
};

const dollarsFirst = (pays: readonly ShopPay[]): ShopPay[] => [
  ...pays.filter(({ kind }) => kind === "dollars"),
  ...pays.filter(({ kind }) => kind !== "dollars"),
];

const closingOnPay = (pay: ShopPay, onDone: () => void): ShopPay => ({
  ...pay,
  onPay: async () => {
    await pay.onPay();
    onDone();
  },
});

const fragmentsShortLine = (price: number, fragments: number): string | null => {
  const bundle = fragments < price ? bundleForFragments(price - fragments) : null;
  return bundle && SHOP_WORDS.short(fragments, bundle.fragments, bundle.cents);
};
