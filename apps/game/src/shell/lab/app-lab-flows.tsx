import { words } from "@/ui/design-system/kit/words";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { IdentityRequestError, SOCIAL_PROVIDERS, type AccountPartner } from "@realms-world/identity";
import { useEffect, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";

import { DayShareSheet } from "@/ui/features/frontier/rollover/day-share-sheet";
import type { DayBest } from "@/ui/features/frontier/rollover/day-share";
import { TARGET_MARKS } from "@/ui/features/frontier/sites/site-marks";
import type { SiteKind } from "@bibliothecadao/eternum";
import { RealmFounding } from "@/launcher/founding/realm-founding";
import { GateHold } from "@/launcher/gate/gate-hold";
import { PlacePage } from "@/launcher/place-page";
import { CodeWindow } from "@/launcher/windows/sign-in-code-window";
import { HandoffWindow } from "@/launcher/windows/sign-in-handoff-window";
import { StartWindow } from "@/launcher/windows/sign-in-start-window";
import { layerswapSourcesOf } from "@realms-world/chain";
import { CARD_CUTS, type CardCut } from "@/utils/card-image";

import { PlayPage } from "../play/play-page";
import { PageAddress } from "../frame/page-address";
import { DayCard, type SharedDay } from "../share/day-card";
import { cardTextFaults, type TextFault } from "./share-card-overlaps";
import { gameRefOf, useDirectory } from "../herald";
import { NotFoundPage } from "../not-found";
import { PageFrame } from "../frame/page-frame";
import { PartnerCheckCard, type PartnerCheckStep } from "../partners/partner-check";
import { StandingPopupCard } from "@/ui/features/frontier/standing-popup-card";
import { PartnerBadges, PartnerRows } from "../partners/partner-profile";
import { NameNewAccount } from "../sign-in/connect-flow";
import { WindowStage } from "./lab-window";
import { useWallClockSeconds } from "../use-now";
import { useLayout } from "../frame/layout";
import { FragmentsPage } from "../shop/fragments-page";
import { purchaseSummary } from "../shop/fragment-payment";
import { CheckoutDrawer } from "../shop/shop-checkout-drawer";
import {
  WalletPayPanel,
  type WalletPayOption,
  type WalletPayPanelProps,
  type WalletPayView,
} from "../shop/wallet-pay-panel";
import {
  LAB_CHAIN,
  LAB_DOORWAYS,
  LAB_INVITE,
  LAB_NEW_ACCOUNTS,
  LAB_PLAYER,
  LAB_QUEST_BONUS,
  LAB_SIGN_IN_EMAIL,
  LAB_SEASON_WAIT,
  labCodeExpiry,
} from "./app-lab-fixtures";

const noop = () => undefined;

const labConnectStep = (step: string | undefined): ReactNode => {
  switch (step) {
    case "start":
    case "start-refused":
    case "opening":
      return (
        <StartWindow
          sending={false}
          preparing={null}
          opening={step === "opening" ? "discord" : null}
          error={step === "start-refused" ? labRefusal("social", "account_not_linked") : null}
          providers={SOCIAL_PROVIDERS}
          onProvider={noop}
          onEmail={noop}
          onClose={noop}
        />
      );
    case "code":
    case "code-refused":
      return (
        <CodeWindow
          email={LAB_SIGN_IN_EMAIL}
          expiresAt={labCodeExpiry()}
          checking={false}
          sending={false}
          error={step === "code-refused" ? labRefusal("code", "TOO_MANY_ATTEMPTS") : null}
          onCode={async () => false}
          onNewCode={noop}
          onChangeEmail={noop}
          onTyping={noop}
          onClose={noop}
        />
      );
    case "handoff":
      return (
        <HandoffWindow
          provider="google"
          checking={false}
          preparing={false}
          error={null}
          onCode={async () => false}
          onRetry={noop}
          onTyping={noop}
          onClose={noop}
        />
      );
    case "name":
    case "name-refused":
    case "name-email":
      return <NameNewAccount session={LAB_NEW_ACCOUNTS[step]} onClaimed={noop} onClose={noop} />;
    default:
      return null;
  }
};

/** A sign-in refusal as the player reads it: the identity service's code through the app's own sentence for it. */
const labRefusal = (action: "social" | "code", code: string) =>
  failureSentence(action, new IdentityRequestError(400, code));

/**
 * Connect's steps one at a time (/lab/app/<screen>/connect/<step>), each in the window over the screen's Play: the
 * start, the emailed code (each also refused: Discord's email has an account, the code was tried too often), the code a
 * Discord sign-in finished in another browser shows, and a new account's name and portrait, with the suggested name
 * passing the rule or refused.
 */
export const LabConnect = () => {
  const { step } = useParams();
  const shown = labConnectStep(step);
  return shown ? <WindowStage>{shown}</WindowStage> : <NotFoundPage />;
};

const LAB_DOORWAY_RESULTS = "/lab/app/season-over/results/0x5245414c4d53-3";

export const LabDoorway = () => {
  const { state } = useParams();
  const now = useWallClockSeconds();
  if (state === "founding") return <LabFounding />;
  const view = state && Object.hasOwn(LAB_DOORWAYS, state) ? LAB_DOORWAYS[state as keyof typeof LAB_DOORWAYS] : null;
  if (!view) return <NotFoundPage />;
  return (
    <>
      <PlacePage name="gate" />
      <GateHold
        view={view}
        opensAt={now + LAB_SEASON_WAIT}
        retry={noop}
        openRealm={noop}
        signIn={noop}
        results={LAB_DOORWAY_RESULTS}
      />
    </>
  );
};

const LabFounding = () => {
  const game = useDirectory().data?.games.find(({ mode }) => mode === "frontier");
  const [founding, setFounding] = useState(false);
  if (!game) return null;
  return (
    <RealmFounding
      game={gameRefOf(game)}
      entry={game}
      asking
      founding={founding}
      takenRealmIds={[]}
      registeredRealmId={null}
      refusal={null}
      onPick={noop}
      onFound={() => setFounding(true)}
    />
  );
};

const LAB_SHARED_DAY: SharedDay = {
  player: LAB_PLAYER,
  game: { chainId: LAB_CHAIN, gameId: 1 },
  day: 6,
  totals: { reveals: 31, cleared: 6, essence: 420, labor: 1_200 },
  rank: { from: 5, to: 4 },
  trail: ["Camp", "Rift", "Camp", "Beasts"],
  best: { kind: "clear", site: "Rift", guard: 640, paid: { resource: "essence", amount: 420 } },
  realm: { name: "Temtinos", order: 5 },
};

const LONGEST_FIGURE = 99_999;

const LAB_HERO_BESTS: readonly DayBest[] = [
  ...(Object.keys(TARGET_MARKS) as SiteKind[]).map(
    (site): DayBest => ({
      kind: "clear",
      site,
      guard: LONGEST_FIGURE,
      paid: { resource: "essence", amount: LONGEST_FIGURE },
    }),
  ),
  { kind: "reveals", count: LONGEST_FIGURE },
];

const LAB_SHARE_CARDS = LAB_HERO_BESTS.flatMap((best) =>
  (Object.keys(CARD_CUTS) as CardCut[]).map((cut) => ({
    id: `${best.kind === "clear" ? best.site : best.kind}-${cut}`,
    best,
    cut,
  })),
);

declare global {
  interface Window {
    __shareCardFaults?: () => Promise<{ card: string; faults: TextFault[] }[]>;
  }
}

export const LabShareCards = () => {
  useEffect(() => {
    const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-share-card="${id}"] .day-card`)!;
    window.__shareCardFaults = () =>
      Promise.all(
        LAB_SHARE_CARDS.map(async ({ id, cut }) => ({
          card: id,
          faults: await cardTextFaults(cardOf(id), CARD_CUTS[cut]),
        })),
      );
    return () => {
      delete window.__shareCardFaults;
    };
  }, []);
  return (
    <div data-hud-mode="frontier">
      {LAB_SHARE_CARDS.map(({ id, best, cut }) => (
        <div key={id} data-share-card={id}>
          <DayCard cut={cut} shared={{ ...LAB_SHARED_DAY, best }} />
        </div>
      ))}
    </div>
  );
};

export const LabDayShare = () => (
  <PageAddress.Provider value="/">
    <PlayPage />
    <div data-hud-mode="frontier">
      <DayShareSheet shared={LAB_SHARED_DAY} onClose={noop} />
    </div>
  </PageAddress.Provider>
);

const LAB_EVM_WALLET = { name: "Rabby Wallet", address: "0xbbe30497bff3c3ecaf0291635142fdc04d4943bc" };
const LAB_SOLANA_WALLET = { name: "Solflare", address: "9JKLWyKA3FrTae4wRcaSK6TDu8n1GNdhJSjpBAPrcpNQ" };

const LAB_EVM_OPTIONS: readonly WalletPayOption[] = [
  { key: "BASE_MAINNET:USDC", network: "BASE_MAINNET", token: "USDC", held: "12.40", gasless: true },
  { key: "ARBITRUM_MAINNET:USDC", network: "ARBITRUM_MAINNET", token: "USDC", held: "3.15", gasless: true },
  { key: "BSC_MAINNET:USDT", network: "BSC_MAINNET", token: "USDT", held: "25.00", gasless: false },
  { key: "ETHEREUM_MAINNET:ETH", network: "ETHEREUM_MAINNET", token: "ETH", held: "0.0123", gasless: false },
  { key: "ETHEREUM_MAINNET:LORDS", network: "ETHEREUM_MAINNET", token: "LORDS", held: "40", gasless: false },
];
const LAB_SOLANA_OPTIONS: readonly WalletPayOption[] = [
  { key: "SOLANA_MAINNET:USDC", network: "SOLANA_MAINNET", token: "USDC", held: "8.00", gasless: false },
  { key: "SOLANA_MAINNET:SOL", network: "SOLANA_MAINNET", token: "SOL", held: "0.21", gasless: false },
];

const LAB_EVERY_EVM_OPTION: readonly WalletPayOption[] = layerswapSourcesOf("evm").map(({ network, token }) => ({
  key: `${network}:${token}`,
  network,
  token,
  held: "1,301.48",
  gasless: token === "USDC",
}));

const picking = (
  options: readonly WalletPayOption[],
  more: Partial<Extract<WalletPayView, { kind: "pick" }>> = {},
): WalletPayView => ({ kind: "pick", options, chosen: options[0]!.key, sending: false, problem: null, ...more });

const LAB_WALLET_PAY_STATES = {
  pick: { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS) },
  "pick-every": { wallet: LAB_EVM_WALLET, view: picking(LAB_EVERY_EVM_OPTION) },
  "pick-one": { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS.slice(3, 4)) },
  "pick-solana": { wallet: LAB_SOLANA_WALLET, view: picking(LAB_SOLANA_OPTIONS) },
  sending: { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS, { sending: true }) },
  reading: { wallet: LAB_EVM_WALLET, view: { kind: "reading" } },
  nothing: { wallet: LAB_EVM_WALLET, view: { kind: "nothing" } },
  "read-failed": { wallet: LAB_EVM_WALLET, view: { kind: "readFailed" } },
  "price-failed": { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS, { problem: { kind: "priceFailed" } }) },
  declined: { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS, { problem: { kind: "declined" } }) },
  "switch-chain": {
    wallet: LAB_EVM_WALLET,
    view: picking(LAB_EVM_OPTIONS, { chosen: "BSC_MAINNET:USDT", problem: { kind: "switchChain" } }),
  },
} satisfies Record<string, { wallet: WalletPayPanelProps["wallet"]; view: WalletPayView }>;

export const LabWalletPay = () => {
  const { state } = useParams();
  const phone = useLayout() === "phone";
  const shown =
    state !== undefined && Object.hasOwn(LAB_WALLET_PAY_STATES, state)
      ? LAB_WALLET_PAY_STATES[state as keyof typeof LAB_WALLET_PAY_STATES]
      : null;
  const [chosen, setChosen] = useState<string | null>(null);
  if (!shown) return <NotFoundPage />;
  const view = shown.view.kind === "pick" && chosen ? { ...shown.view, chosen } : shown.view;
  return (
    <PageAddress.Provider value="/shop">
      <FragmentsPage />
      <CheckoutDrawer phone={phone} onClose={noop}>
        <WalletPayPanel
          cents={100}
          label={purchaseSummary(100).label}
          wallet={shown.wallet}
          view={view}
          onChoose={setChosen}
          onPay={noop}
          onRetry={noop}
          onSwitchWallet={noop}
          onCancel={noop}
        />
      </CheckoutDrawer>
    </PageAddress.Provider>
  );
};

const LAB_PARTNER_STEPS = {
  ask: "ask",
  connecting: "connecting",
  signing: "signing",
  checking: "checking",
  verified: "verified",
  "not-listed": "notListed",
  taken: "taken",
  unproven: "unproven",
  declined: "declined",
  failed: "failed",
} as const satisfies Record<string, PartnerCheckStep>;
const LAB_PARTNER_TAG = { wallet: "0xbbe3a1c09d2f4e7b8c55a6f0e91d2c3b5a7f43bc", verifiedAt: 1_765_300_000 };
const LAB_PARTNER_ROWS = {
  rows: [{ partner: "clash-of-coins", invited: true, tag: null }],
  "rows-tagged": [{ partner: "clash-of-coins", invited: true, tag: LAB_PARTNER_TAG }],
} as const satisfies Record<string, readonly AccountPartner[]>;

export const LabPartnerCheck = () => {
  const { state = "" } = useParams();
  if (Object.hasOwn(LAB_PARTNER_ROWS, state)) {
    const partners = LAB_PARTNER_ROWS[state as keyof typeof LAB_PARTNER_ROWS];
    return (
      <PageFrame>
        <div className="flex max-w-column flex-col gap-4">
          <PartnerBadges partners={partners} />
          <PartnerRows partners={partners} onCheck={noop} />
        </div>
      </PageFrame>
    );
  }
  if (!Object.hasOwn(LAB_PARTNER_STEPS, state)) return <NotFoundPage />;
  return (
    <PageAddress.Provider value="/">
      <PlayPage />
      <PartnerCheckCard
        Card={StandingPopupCard}
        partner="clash-of-coins"
        step={LAB_PARTNER_STEPS[state as keyof typeof LAB_PARTNER_STEPS]}
        onCheck={noop}
        onClose={noop}
      />
    </PageAddress.Provider>
  );
};
