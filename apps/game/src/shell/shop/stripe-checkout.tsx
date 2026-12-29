import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { StripePaymentIntent } from "@realms-world/identity";

import { shopBanner } from "@/launcher/shop/shop-banner";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { identityClient } from "@/hooks/context/identity-session";
import { paintingSources } from "@/three/constants/paintings";
import { DESKTOP_RAIL } from "@/three/game-ui/frame-places";
import { KIT_FACES } from "@/three/ui/ui-faces";
import { UI_SKIN } from "@/three/ui/ui-skin";
import type { UiRendered } from "@/three/ui/ui-tile";
import { drawTile, tileMargin } from "@/three/ui/ui-tile-pen";
import { FONTS, HUD_PHONE, HUD_TYPE } from "@/tokens";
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

const { tone } = UI_SKIN;
const actionClass =
  "relative isolate min-h-11 px-4 font-bold enabled:hover:brightness-110 enabled:active:translate-y-0.5";

const Face = ({ tile }: { tile: UiRendered["tile"] }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const pen = canvas.getContext("2d")!;
    const resize = new ResizeObserver(() => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const scale = window.devicePixelRatio;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const margin = tileMargin(tile) * scale;
      pen.translate(-margin, -margin);
      drawTile(pen, tile, { width, height }, scale, null);
    });
    resize.observe(canvas);
    return () => resize.disconnect();
  }, [tile]);
  return <canvas aria-hidden="true" ref={ref} className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />;
};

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

  const error = refusal
    ? words.fragmentsPage.refused[refusal]
    : loadFailure
      ? words.fragmentsPage.checkoutFailed[loadFailure.step]
      : decline;
  const pay = KIT_FACES.surface.primary[ready ? "rest" : "off"];
  const { top, edge, tools } = DESKTOP_RAIL;
  return (
    <section
      role="dialog"
      aria-label={words.fragmentsPage.stripeHeading}
      className="relative isolate flex max-h-[90dvh] w-full max-w-md flex-col p-px drop-shadow-xl"
      style={{
        marginTop: phone ? undefined : top - edge,
        maxHeight: phone ? undefined : `calc(100dvh - ${top + tools + edge}px)`,
        fontFamily: FONTS.body,
        fontSize: phone ? HUD_PHONE["text-body"] : HUD_TYPE.body.size,
        fontWeight: HUD_TYPE.body.weight,
        color: tone.ink,
      }}
    >
      <Face tile={KIT_FACES.surface.pane.rest.rendered!.tile} />
      <header
        className="flex shrink-0 items-center gap-2 pl-4 pr-2 py-2"
        style={{
          minHeight: phone ? 104 : 134,
          borderBottom: "1px solid " + tone.line,
          backgroundImage: `linear-gradient(90deg, ${tone.ground}, color-mix(in srgb, ${tone.ground} 78%, transparent) 62%, transparent), url("${paintingSources(banner.painting).src}")`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <span
          className="flex-1 text-balance leading-tight"
          style={{ fontFamily: FONTS.ui, fontSize: HUD_TYPE.display.size, fontWeight: HUD_TYPE.display.weight }}
        >
          <small
            className="block mb-1 tracking-wide"
            style={{ fontFamily: FONTS.body, fontSize: HUD_TYPE.label.size, color: tone.gold }}
          >
            {banner.eyebrow}
          </small>
          {words.fragmentsPage.stripeHeading}
        </span>
        <img src={banner.artUrl} alt="" className="size-20 shrink-0 object-contain" />
        {phone && (
          <button
            type="button"
            className="relative isolate size-10 shrink-0 self-start"
            aria-label={words.close}
            onClick={onClose}
          >
            <Face tile={KIT_FACES.close.rest.tile} />
          </button>
        )}
      </header>
      <form
        className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4"
        data-stripe-checkout
        onSubmit={(event) => void submit(event)}
      >
        <p
          className="flex flex-wrap items-baseline justify-between gap-2 font-bold"
          style={{ fontSize: HUD_TYPE.title.size }}
        >
          <span>{summary.label}</span>
          <b style={{ color: tone.gold, fontSize: HUD_TYPE.display.size }}>
            {words.fragmentsPage.price(summary.cents)}
          </b>
        </p>
        {!ready && !error && <p role="status">{words.fragmentsPage.stripeLoading}</p>}
        <div ref={mountRef} className="empty:hidden" data-stripe-element />
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 p-2"
            style={{ background: tone.well, color: refusal ? tone.warn : tone.bad }}
          >
            {error}
            {loadFailure && !refusal && (
              <button
                type="button"
                className={actionClass}
                style={{ color: tone.ink }}
                onClick={() => setAttempt((count) => count + 1)}
              >
                <Face tile={KIT_FACES.surface.secondary.rest.rendered!.tile} />
                {words.tryAgain}
              </button>
            )}
          </div>
        )}
        <div className="flex gap-2" style={{ fontSize: HUD_TYPE.title.size }}>
          <button type="button" className={actionClass} onClick={onCancel} disabled={hold.isTaken}>
            <Face tile={KIT_FACES.surface.secondary.rest.rendered!.tile} />
            {cancelCheckoutLabel(order)}
          </button>
          <button
            className={actionClass + " flex-1"}
            type="submit"
            disabled={!ready || hold.isTaken}
            aria-busy={hold.isTaken}
            style={{ color: ready ? tone.dark : tone.muted }}
          >
            <Face tile={pay.rendered!.tile} />
            {hold.isTaken ? words.fragmentsPage.stripeProcessing : words.fragmentsPage.pay(summary.cents)}
          </button>
        </div>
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
