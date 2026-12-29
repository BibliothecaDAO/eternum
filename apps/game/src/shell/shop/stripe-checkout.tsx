import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StripePaymentIntent } from "@realms-world/identity";

import { shopBanner } from "@/launcher/shop/shop-banner";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { identityClient } from "@/hooks/context/identity-session";
import { paintingSources } from "@/three/constants/paintings";
import { HudActions, HudButton, HudNotice, HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import {
  purchaseShowcase,
  purchaseSummary,
  shopRefusalOf,
  type ShopGameRef,
  cancelCheckoutLabel,
} from "./fragment-payment";
import type { PaymentInFlight } from "./payment-in-flight";
import { useDollarsHold } from "./payments-waiting";
import { orderFields, paidOrderOf, type ShopOrder } from "./fragments-route";
import { loadStripeJs, type StripeElements, type StripeInstance } from "./stripe-loader";

type CheckoutStep = keyof typeof words.fragmentsPage.checkoutFailed;

interface StripeCheckoutProps {
  readonly game: ShopGameRef;
  readonly order: ShopOrder;
  readonly publishableKey: string;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onClose: () => void;
  readonly onCancel: () => void;
}

const StripeCheckout = ({ game, order, publishableKey, onPaid, onCancel, onClose }: StripeCheckoutProps) => {
  const phone = useHudLayout() !== "desktop";
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stripeRef = useRef<StripeInstance | null>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const [intent, setIntent] = useState<StripePaymentIntent | null>(null);
  const [ready, setReady] = useState(false);
  const hold = useDollarsHold(order, words.fragmentsPage.stripeProcessing);
  const [decline, setDecline] = useState<string | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ step: CheckoutStep; error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const { chainId, gameId } = game;
  const summary = purchaseSummary(order);
  const banner = shopBanner(purchaseShowcase(order, null).art);
  const refusal = shopRefusalOf(loadFailure?.error);

  useEffect(() => {
    let active = true;
    let element: { unmount: () => void } | null = null;
    setReady(false);
    setLoadFailure(null);
    setDecline(null);
    const boot = async () => {
      let step: CheckoutStep = "price";
      try {
        const created = await identityClient.createStripeIntent({ chainId, gameId, ...orderFields(order) });
        if (!active) return;
        setIntent(created);
        step = "form";
        const stripe = await loadStripeJs(publishableKey);
        if (!active || !mountRef.current) return;
        const elements = stripe.elements({ clientSecret: created.clientSecret, appearance: { theme: "night" } });
        const paymentElement = elements.create("payment");
        paymentElement.mount(mountRef.current);
        stripeRef.current = stripe;
        elementsRef.current = elements;
        element = paymentElement;
        setReady(true);
      } catch (caught) {
        console.error("checkout_failed", { step, error: caught });
        if (active) setLoadFailure({ step, error: caught });
      }
    };
    void boot();
    return () => {
      active = false;
      element?.unmount();
      stripeRef.current = null;
      elementsRef.current = null;
    };
  }, [chainId, gameId, order, publishableKey, attempt]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const stripe = stripeRef.current;
    const elements = elementsRef.current;
    if (!stripe || !elements || !intent || hold.isTaken) return;
    setDecline(null);
    try {
      await hold.during(async () => {
        const result = await stripe.confirmPayment({ elements, redirect: "if_required" });
        if (result.error) setDecline(result.error.message ?? words.fragmentsPage.stripeUnavailable);
        else onPaid(cardPaymentOf(intent, order));
      });
    } catch (caught) {
      setDecline(caught instanceof Error ? caught.message : words.fragmentsPage.stripeUnavailable);
    }
  };

  return (
    <section className="ui ui-window w-full max-w-md" role="dialog" aria-label={words.fragmentsPage.stripeHeading}>
      <header
        className="ui-window__bar"
        style={{
          backgroundImage: `linear-gradient(90deg, var(--hud-surface-from), rgb(0 0 0 / 65%) 75%, transparent), url("${paintingSources(banner.painting).src}")`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <span className="flex-1 text-balance">
          <small className="block text-xs uppercase">{banner.eyebrow}</small>
          {words.fragmentsPage.stripeHeading}
        </span>
        <img src={banner.artUrl} alt="" className="size-16 shrink-0 object-contain" />
        {phone && <HudIconButton icon="close" label={words.close} kind="quiet" onClick={onClose} />}
      </header>
      <form
        className="ui-window__body flex flex-col gap-3"
        data-stripe-checkout
        onSubmit={(event) => void submit(event)}
      >
        <p className="flex flex-wrap items-baseline justify-between gap-2">
          <span>{summary.label}</span>
          <b className="text-title text-kit-gold">{words.fragmentsPage.price(summary.cents)}</b>
        </p>
        {!ready && loadFailure === null && <HudNotice line={words.fragmentsPage.stripeLoading} />}
        <div ref={mountRef} className="min-h-10" data-stripe-element />
        {decline && <HudNotice tone="bad" line={decline} />}
        {refusal && <HudNotice tone="warn" line={words.fragmentsPage.refused[refusal]} />}
        {loadFailure && !refusal && (
          <HudNotice
            tone="bad"
            line={words.fragmentsPage.checkoutFailed[loadFailure.step]}
            retry={() => setAttempt((count) => count + 1)}
          />
        )}
        <HudActions>
          <HudButton kind="quiet" onClick={onCancel} disabled={hold.isTaken}>
            {cancelCheckoutLabel(order)}
          </HudButton>
          <HudButton
            kind="primary"
            type="submit"
            icon={summary.icon}
            disabled={!ready}
            busy={hold.isTaken ? words.fragmentsPage.stripeProcessing : undefined}
          >
            {words.fragmentsPage.pay(summary.cents)}
          </HudButton>
        </HudActions>
      </form>
    </section>
  );
};

const cardPaymentOf = ({ intentId }: StripePaymentIntent, order: ShopOrder): PaymentInFlight => ({
  quoteId: intentId,
  rail: "stripe",
  ...paidOrderOf(order),
  owner: null,
  nonce: null,
  hash: intentId,
  expiresAt: null,
  at: Date.now(),
});

export default StripeCheckout;
