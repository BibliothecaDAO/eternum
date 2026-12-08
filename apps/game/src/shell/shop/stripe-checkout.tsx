import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StripePaymentIntent } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";

import { CheckoutFailure, type CheckoutStep } from "./checkout-failure";
import { purchaseSummary, shopRefusalOf, type ShopGameRef, cancelCheckoutLabel } from "./fragment-payment";
import type { PaymentInFlight } from "./payment-in-flight";
import type { DirectPurchaseTarget } from "./fragments-route";
import { loadStripeJs, type StripeElements, type StripeInstance } from "./stripe-loader";

interface StripeCheckoutProps {
  readonly game: ShopGameRef;
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly publishableKey: string;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

const StripeCheckout = ({ game, fragments, target, publishableKey, onPaid, onCancel }: StripeCheckoutProps) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stripeRef = useRef<StripeInstance | null>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const [intent, setIntent] = useState<StripePaymentIntent | null>(null);
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [decline, setDecline] = useState<string | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ step: CheckoutStep; error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const { chainId, gameId } = game;
  const targetKey = target
    ? `${target.kind === "pack" ? `pack:${target.packId}` : "seal"}${target.gift ? ":gift" : ""}`
    : `fragments:${fragments}`;
  const summary = purchaseSummary(fragments, target);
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
        const created = await identityClient.createStripeIntent(
          target ? { chainId, gameId, target } : { chainId, gameId, fragments },
        );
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
  }, [chainId, gameId, fragments, target, targetKey, publishableKey, attempt]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!stripeRef.current || !elementsRef.current || !intent || submitting) return;
    setDecline(null);
    setSubmitting(true);
    try {
      const result = await stripeRef.current.confirmPayment({
        elements: elementsRef.current,
        redirect: "if_required",
      });
      if (result.error) {
        setDecline(result.error.message ?? FRAGMENTS_PAGE_WORDS.stripeUnavailable);
        setSubmitting(false);
        return;
      }
      onPaid({
        quoteId: intent.intentId,
        rail: "stripe",
        fragments: intent.fragments,
        ...(target ? { target } : {}),
        owner: null,
        nonce: null,
        hash: intent.intentId,
        expiresAt: null,
        at: Date.now(),
      });
    } catch (caught) {
      setDecline(caught instanceof Error ? caught.message : FRAGMENTS_PAGE_WORDS.stripeUnavailable);
      setSubmitting(false);
    }
  };

  return (
    <AppPanel icon={summary.icon} title={FRAGMENTS_PAGE_WORDS.stripeHeading}>
      <form className="flex flex-col gap-3" data-stripe-checkout onSubmit={(event) => void submit(event)}>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        {!ready && loadFailure === null && <AppNotice line={FRAGMENTS_PAGE_WORDS.stripeLoading} />}
        <div ref={mountRef} className="shop-stripe-element" data-stripe-element />
        {decline && <AppNotice tone="bad" line={decline} />}
        {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
        {loadFailure && !refusal && (
          <CheckoutFailure
            step={loadFailure.step}
            error={loadFailure.error}
            retry={() => setAttempt((count) => count + 1)}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <AppButton
            kind="primary"
            size="lg"
            type="submit"
            icon={summary.icon}
            disabled={!ready || submitting}
            busy={submitting ? FRAGMENTS_PAGE_WORDS.stripeProcessing : undefined}
          >
            {FRAGMENTS_PAGE_WORDS.pay(summary.cents)}
          </AppButton>
          <AppButton kind="quiet" onClick={onCancel}>
            {cancelCheckoutLabel(target)}
          </AppButton>
        </div>
      </form>
    </AppPanel>
  );
};

export default StripeCheckout;
