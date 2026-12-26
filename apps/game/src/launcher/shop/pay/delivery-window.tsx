import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useCopy } from "@/hooks/use-copy";
import { giftSealShareUrl, invalidateGiftedSealCodes, useGiftedSealCodes } from "@/shell/play/gifted-seal-codes";
import { purchaseShowcase, purchaseSummary } from "@/shell/shop/fragment-payment";
import { orderOfPaid } from "@/shell/shop/fragments-route";
import type { PaymentInFlight } from "@/shell/shop/payment-in-flight";
import { deliveryLine, isWalletAsked } from "@/shell/shop/payments-waiting";
import { useDelivery } from "@/shell/shop/use-delivery";
import { bar, button, figure, read, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { useBackupOffer } from "../../windows/use-backup-offer";
import { failureText } from "../../windows/failure-text";
import { smallWindow } from "../../windows/small-window";
import { WalletBackupWindow } from "../../windows/wallet-backup-window";
import { useSmallWindow } from "../../windows/window-slot";
import { PaySeat } from "../pay-seat";
import { insideLines } from "../stall-shelf";
import { PRODUCT_ART } from "./pack-window";
import { RefusedWindow } from "./refused-window";

const said = words.fragmentsPage;
const CHECKING = { value: 1, max: 4 } as const;
const ON_ITS_WAY = { value: 9, max: 10 } as const;

interface DeliveryWindowProps {
  inFlight: PaymentInFlight;
  questBonusPercent: number | null;
  onSettled: () => void;
  onAgain: () => void;
  onClose: () => void;
  onDone?: () => void;
}

export const DeliveryWindow = ({
  inFlight,
  questBonusPercent,
  onSettled,
  onAgain,
  onClose,
  onDone = onAgain,
}: DeliveryWindowProps) => {
  const backup = useBackupOffer(inFlight.rail === "evm");
  const collect = () => {
    if (!backup.ask()) onDone();
  };
  const { payment, isUnread, isDelivered, refusal, check } = useDelivery(inFlight, onSettled);
  const order = orderOfPaid(inFlight);
  const { label } = purchaseSummary(order);
  if (backup.open) return <WalletBackupWindow privyAppId={backup.privyAppId} offered onClose={onDone} />;
  if (refusal === "quote_expired")
    return (
      <RefusedWindow
        title={label}
        line={said.refused[refusal]}
        again={check}
        other={{ word: words.fragmentsPage.walletPay.back, press: onAgain }}
        onClose={onClose}
      />
    );
  if (refusal !== null)
    return (
      <RefusedWindow
        title={label}
        line={said.refused[refusal]}
        other={{ word: words.shop.done, press: onAgain }}
        onClose={onAgain}
      />
    );
  if (isUnread) return <RefusedWindow title={label} line={said.checkoutFailed.check} again={check} onClose={onClose} />;
  if (!isDelivered)
    return (
      <PaySeat order={order} questBonusPercent={null} stage="sent">
        <OnItsWay inFlight={inFlight} payment={payment} onClose={onClose} />
      </PaySeat>
    );
  if (inFlight.target?.gift)
    return (
      <PaySeat order={order} questBonusPercent={null} stage="opened">
        <GiftWindow name={label} giftEventId={payment?.giftEventId ?? null} order={order} onDone={onDone} />
      </PaySeat>
    );
  return (
    <PaySeat order={order} questBonusPercent={questBonusPercent} stage="opened">
      <DeliveredWindow order={order} questBonusPercent={questBonusPercent} onDone={collect} />
    </PaySeat>
  );
};

const OnItsWay = ({
  inFlight,
  payment,
  onClose,
}: {
  inFlight: PaymentInFlight;
  payment: ReturnType<typeof useDelivery>["payment"];
  onClose: () => void;
}) => {
  const order = orderOfPaid(inFlight);
  const { art } = purchaseShowcase(order, null);
  const { line, value, max, isSent } = progressOf(inFlight, payment);
  useSmallWindow(
    smallWindow({
      title: purchaseSummary(order).label,
      close: onClose,
      body: () => [
        row([image(art, PRODUCT_ART)], { justify: "center" }),
        text(line, TYPE.strong, TONE.ink, { align: "center", element: { tag: "p", attributes: { role: "status" } } }),
        row([bar({ label: line, value, max, tint: "gold", grow: 1 })]),
        isSent && text(said.safeToClose, TYPE.label, TONE.muted, { align: "center" }),
      ],
    }),
  );
  return null;
};

const progressOf = (
  inFlight: PaymentInFlight,
  payment: ReturnType<typeof useDelivery>["payment"],
): { line: string; value: number; max: number; isSent: boolean } => {
  if (payment?.progress) {
    const { needed } = payment.progress;
    const value = Math.min(payment.progress.confirmations, needed);
    return { line: said.confirmingBlocks(value, needed), value, max: needed, isSent: true };
  }
  if (isWalletAsked(inFlight)) return { line: words.wallet.checkWallet, ...CHECKING, isSent: false };
  if (payment?.state === "awaiting") return { line: words.value.onItsWay, ...CHECKING, isSent: true };
  return { line: deliveryLine(orderOfPaid(inFlight)), ...ON_ITS_WAY, isSent: true };
};

interface DeliveredWindowProps {
  order: ReturnType<typeof orderOfPaid>;
  questBonusPercent: number | null;
  onDone: () => void;
}

const deliveredAs = (order: DeliveredWindowProps["order"]): string =>
  typeof order === "number" ? String(order) : order.kind;

const DeliveredWindow = ({ order, questBonusPercent, onDone }: DeliveredWindowProps) => {
  const { art, revealTitle, rewards } = purchaseShowcase(order, questBonusPercent);
  useSmallWindow(
    smallWindow({
      title: revealTitle,
      close: onDone,
      body: (_width, height) => [
        column(
          [row([image(art, artBeside(rewards.length, height))], { justify: "center" }), column(insideLines(rewards))],
          { gap: 4, element: { tag: "div", attributes: { "data-fragments-delivered": deliveredAs(order) } } },
        ),
      ],
      actions: [button(words.shop.collect, onDone, { kind: "send", size: "large" })],
    }),
  );
  return null;
};

const INSIDE_LINE = 44;
const LEAST_ART = 96;

const artBeside = (lines: number, height: number): number =>
  Math.max(LEAST_ART, Math.min(PRODUCT_ART, height - lines * INSIDE_LINE - 44));

interface GiftWindowProps {
  name: string;
  giftEventId: string | null;
  order: DeliveredWindowProps["order"];
  onDone: () => void;
}

const GiftWindow = ({ name, giftEventId, order, onDone }: GiftWindowProps) => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const queryClient = useQueryClient();
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const code = gifts.find((gift) => gift.eventId === giftEventId)?.code ?? null;
  const { copy, copied, failed } = useCopy<"code" | "link">();
  useEffect(() => {
    void invalidateGiftedSealCodes(queryClient, owner);
  }, [queryClient, owner]);
  const { art, revealTitle } = purchaseShowcase(order, null);
  useSmallWindow(
    smallWindow({
      title: revealTitle,
      close: onDone,
      body: () => [
        row([image(art, PRODUCT_ART)], { justify: "center" }),
        figure({
          value: code ?? words.shop.gifting,
          caption: words.shop.giftCodeOf(name),
          well: true,
          attributes: { "data-gift-code": code ?? "", "data-fragments-delivered": deliveredAs(order) },
        }),
        code !== null &&
          row(
            [
              button(copied("code") ? words.shop.copied : words.shop.copyCode, () => copy("code", code), {
                iconUrl: iconUrl("copy"),
                grow: 1,
              }),
              button(
                copied("link") ? words.shop.copied : words.shop.copyLink,
                () => copy("link", giftSealShareUrl(code)),
                {
                  tint: "gold",
                  iconUrl: iconUrl("share"),
                  grow: 1,
                },
              ),
            ],
            { gap: 10 },
          ),
        failureText(failed ? words.invite.copyFailed : null),
        code === null && read(said.safeToClose, { align: "center" }),
        button(words.shop.done, onDone, { size: "large" }),
      ],
    }),
  );
  return null;
};
