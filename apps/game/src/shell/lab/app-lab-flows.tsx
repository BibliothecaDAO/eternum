import { words } from "@/ui/design-system/kit/words";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { IdentityRequestError, SOCIAL_PROVIDERS } from "@realms-world/identity";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useParams } from "react-router-dom";

import type { DayBest } from "@/ui/features/frontier/rollover/day-share";
import { TARGET_MARKS } from "@/ui/features/frontier/sites/site-marks";
import type { SiteKind } from "@bibliothecadao/eternum";
import { RealmFounding } from "@/launcher/founding/realm-founding";
import { GateHold } from "@/launcher/gate/gate-hold";
import { PlacePage } from "@/launcher/place-page";
import { CodeWindow } from "@/launcher/windows/sign-in-code-window";
import { HandoffWindow } from "@/launcher/windows/sign-in-handoff-window";
import { StartWindow } from "@/launcher/windows/sign-in-start-window";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { CARD_CUTS, type CardCut, cardFile } from "@/utils/card-image";

import { dayCard, type SharedDay } from "../share/day-card";
import { cardTextFaults, type TextFault } from "./share-card-overlaps";
import { gameRefOf, useDirectory } from "../herald";
import { LostPage } from "@/launcher/windows/lost-page";
import { PartnerCheckCard, type PartnerCheckStep } from "../partners/partner-check";
import { NameNewAccount } from "../sign-in/connect-flow";
import { WindowStage } from "./lab-window";
import { useWallClockSeconds } from "../use-now";
import {
  LAB_CHAIN,
  LAB_DOORWAYS,
  LAB_NEW_ACCOUNTS,
  LAB_PLAYER,
  LAB_SIGN_IN_EMAIL,
  LAB_SEASON_WAIT,
  labCodeExpiry,
} from "./app-lab-fixtures";

const noop = () => undefined;

const labStart = (shown: Partial<Pick<ComponentProps<typeof StartWindow>, "opening" | "error">> = {}) => (
  <StartWindow
    sending={false}
    preparing={null}
    opening={null}
    error={null}
    providers={SOCIAL_PROVIDERS}
    onProvider={noop}
    onEmail={noop}
    onClose={noop}
    {...shown}
  />
);

const labCode = (error: string | null) => (
  <CodeWindow
    email={LAB_SIGN_IN_EMAIL}
    expiresAt={labCodeExpiry()}
    checking={false}
    sending={false}
    error={error}
    onCode={async () => false}
    onNewCode={noop}
    onChangeEmail={noop}
    onTyping={noop}
    onClose={noop}
  />
);

const labName = (account: keyof typeof LAB_NEW_ACCOUNTS) => (
  <NameNewAccount session={LAB_NEW_ACCOUNTS[account]} onClaimed={noop} onClose={noop} />
);

const labHandoff = (error: string | null) => (
  <HandoffWindow
    provider="google"
    checking={false}
    preparing={false}
    error={error}
    onCode={async () => false}
    onRetry={noop}
    onTyping={noop}
    onClose={noop}
  />
);

const LAB_CONNECT_STEPS = {
  start: () => labStart(),
  "start-refused": () => labStart({ error: labRefusal("social", "account_not_linked") }),
  "start-busy": () => labStart({ error: labRefusal("social", "too_many_sign_ins") }),
  "start-no-mail": () => labStart({ error: words.signIn.codeNotSent(["discord", "google"]) }),
  "start-no-codes": () => labStart({ error: words.signIn.noCodesToday(["discord", "google"]) }),
  opening: () => labStart({ opening: "discord" }),
  code: () => labCode(null),
  "code-refused": () => labCode(labRefusal("code", "TOO_MANY_ATTEMPTS")),
  "code-busy": () => labCode(labRefusal("code", "too_many_sign_ins")),
  handoff: () => labHandoff(null),
  "handoff-busy": () => labHandoff(labRefusal("handoff", "too_many_sign_ins")),
  name: () => labName("name"),
  "name-refused": () => labName("name-refused"),
  "name-email": () => labName("name-email"),
} satisfies Record<string, () => ReactNode>;

export type LabConnectStep = keyof typeof LAB_CONNECT_STEPS;

/** A sign-in refusal as the player reads it: the identity service's code through the app's own sentence for it. */
const labRefusal = (action: "social" | "code" | "handoff", code: string) =>
  failureSentence(action, new IdentityRequestError(400, code));

/**
 * Connect's steps one at a time (/lab/app/<screen>/connect/<step>), each in the window over the screen's Play: the
 * start, the emailed code (each also refused: Discord's email has an account, the code was tried too often), the code a
 * Discord sign-in finished in another browser shows, and a new account's name and portrait, with the suggested name
 * passing the rule or refused.
 */
export const LabConnect = () => {
  const { step = "" } = useParams();
  if (!Object.hasOwn(LAB_CONNECT_STEPS, step)) return <LostPage />;
  return <WindowStage>{LAB_CONNECT_STEPS[step as LabConnectStep]()}</WindowStage>;
};

const LAB_DOORWAY_RESULTS = "/lab/app/season-over/results/0x5245414c4d53-3";

export const LabDoorway = () => {
  const { state } = useParams();
  const now = useWallClockSeconds();
  if (state && Object.hasOwn(LAB_FOUNDING, state)) return LAB_FOUNDING[state as keyof typeof LAB_FOUNDING];
  const view = state && Object.hasOwn(LAB_DOORWAYS, state) ? LAB_DOORWAYS[state as keyof typeof LAB_DOORWAYS] : null;
  if (!view) return <LostPage />;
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

const LabFounding = ({ refusal = null, byNumber = false }: { refusal?: string | null; byNumber?: boolean }) => {
  const game = useDirectory().data?.games.find(({ mode }) => mode === (byNumber ? "eternum" : "frontier"));
  const [founding, setFounding] = useState(false);
  if (!game) return null;
  return (
    <RealmFounding
      game={gameRefOf(game)}
      entry={byNumber ? { ...game, dev_mode_on: true } : game}
      asking
      founding={founding}
      takenRealmIds={[]}
      registeredRealmId={null}
      refusal={refusal}
      onPick={noop}
      onFound={() => setFounding(true)}
    />
  );
};

const LAB_FOUNDING = {
  founding: <LabFounding />,
  "founding-refused": <LabFounding refusal={words.heldRealmsUnreadable} />,
  "founding-number": <LabFounding byNumber />,
};

export type LabDoorwayState = keyof typeof LAB_DOORWAYS | keyof typeof LAB_FOUNDING;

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

const LAB_CARD_PLAYER = { name: "Ashwalker", portrait: playerPortraitUrl(LAB_PLAYER, null) };

const LAB_SHARE_CARDS = LAB_HERO_BESTS.flatMap((best) =>
  (Object.keys(CARD_CUTS) as CardCut[]).map((cut) => ({
    id: `${best.kind === "clear" ? best.site : best.kind}-${cut}`,
    draw: () => dayCard({ ...LAB_SHARED_DAY, best }, LAB_CARD_PLAYER, cut),
    size: CARD_CUTS[cut],
  })),
);

declare global {
  interface Window {
    __shareCardFaults?: () => Promise<{ card: string; faults: TextFault[] }[]>;
  }
}

export const LabShareCards = () => {
  const [pictures, setPictures] = useState<string[]>([]);
  useEffect(() => {
    window.__shareCardFaults = () =>
      Promise.all(
        LAB_SHARE_CARDS.map(async ({ id, draw, size }) => ({ card: id, faults: await cardTextFaults(draw(), size) })),
      );
    void Promise.all(LAB_SHARE_CARDS.map(({ id, draw, size }) => cardFile(draw(), size, id))).then((files) =>
      setPictures(files.map((file) => URL.createObjectURL(file))),
    );
    return () => {
      delete window.__shareCardFaults;
    };
  }, []);
  return (
    <>
      <PlacePage name="home" />
      {LAB_SHARE_CARDS.map(
        ({ id, size }, index) =>
          pictures[index] && (
            <img key={id} className="relative" data-share-card={id} src={pictures[index]} alt={id} {...size} />
          ),
      )}
    </>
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

export type LabPartnerState = keyof typeof LAB_PARTNER_STEPS;

export const LabPartnerCheck = () => {
  const { state = "" } = useParams();
  if (!Object.hasOwn(LAB_PARTNER_STEPS, state)) return <LostPage />;
  return (
    <>
      <PlacePage name="home" />
      <PartnerCheckCard
        partner="clash-of-coins"
        step={LAB_PARTNER_STEPS[state as LabPartnerState]}
        onCheck={noop}
        onClose={noop}
      />
    </>
  );
};
