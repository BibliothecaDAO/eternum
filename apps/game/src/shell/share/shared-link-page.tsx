import { useQuery } from "@tanstack/react-query";
import { aspectName, catalogAspectId, orders, ordersOfAspect, type AspectId } from "@bibliothecadao/types";
import { isShareChannel, sharedMomentOf, type OpenedShare } from "@realms-world/identity";
import { useParams, useSearchParams } from "react-router-dom";

import { identityClient, useIdentitySession } from "@/hooks/context/identity-session";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { AGE_LOCKUP, orderMeaning } from "@/ui/design-system/icon-meaning";
import { AppButton, AppNotice, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { AppCountdownChip } from "@/ui/design-system/kit/clock-chip";
import { words } from "@/ui/design-system/kit/words";

import { useRequestSignIn } from "../sign-in/connect";
import { useSeasonCalendar } from "../season-calendar";
import { keepOpenedShareCode, useClaimCarriedShareCode } from "./own-shares";
import { StageFrame } from "../frame/stage-frame";
import { ageOf } from "../play/ages";
import { seasonOpening } from "../season";
import { useWallClockSeconds } from "../use-now";

/** A shared link's code as identity makes it; anything else in the address is no link. */
const SHARE_CODE = /^[A-Za-z0-9]{8}$/;

type Invite = Extract<OpenedShare, { kind: "aspect" }>;

export const SharedLinkPage = () => {
  const { code } = useParams();
  const [search] = useSearchParams();
  const via = search.get("via");
  const valid = code !== undefined && SHARE_CODE.test(code);
  const opened = useQuery({
    queryKey: ["sharedLink", code],
    queryFn: async () => {
      const shared = await identityClient.openShare(code!, isShareChannel(via) ? via : null);
      keepOpenedShareCode(code!);
      return shared;
    },
    enabled: valid,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  useClaimCarriedShareCode(opened.data);
  const { status } = useIdentitySession();
  const signedIn = status === "signed-in";
  const calendar = useSeasonCalendar();
  const now = useWallClockSeconds();
  const opening = calendar.data ? seasonOpening(calendar.data.phases, now) : null;
  const notice = !valid || opened.isError ? <AppNotice tone="warn" line={words.sharedLink.unknown} /> : undefined;
  const shared = opened.data;
  const verb =
    status === "loading" || calendar.isPending ? (
      <AppSkeleton rows={1} />
    ) : opening && !signedIn ? (
      <CreateAccount />
    ) : (
      <StartAdventure />
    );
  return (
    <StageFrame notice={notice} verb={verb}>
      <img src={AGE_LOCKUP.frontier} alt={ageOf("frontier").name} className="h-28 w-auto" />
      {shared?.kind === "aspect" ? (
        <InviteCard invite={shared} />
      ) : (
        shared && (
          <h1 className="text-app-title text-app-ink">{words.sharedLink.title(shared.name, sharedMomentOf(shared))}</h1>
        )
      )}
      {opening && <AppCountdownChip prefix="starts" at={opening.startsAt} now={now} />}
      <p className="text-app-body text-app-muted">
        {shared?.kind === "aspect" ? <InviteLine invite={shared} /> : words.sharedLink.pitch}
      </p>
    </StageFrame>
  );
};

const InviteCard = ({ invite }: { invite: Invite }) =>
  invite.moment == null ? (
    <section data-shared-invite className="app-well flex w-full flex-col gap-1 p-4 text-left">
      <h1 className="text-app-title text-app-ink">{words.sharedLink.invites(invite.name)}</h1>
      {invite.moment === null && <span className="text-app-label text-app-muted">{words.sharedLink.pickAspect}</span>}
    </section>
  ) : (
    <AspectInviteCard invite={invite} aspect={catalogAspectId(invite.moment)} />
  );

const AspectInviteCard = ({ invite, aspect }: { invite: Invite; aspect: AspectId }) => {
  const aspectOrders = ordersOfAspect(aspect);
  return (
    <section data-shared-invite className="app-well flex w-full items-center gap-3 p-4 text-left">
      <AspectMark aspect={aspect} size={64} decorative />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-app-label text-app-muted">{words.sharedLink.invites(invite.name)}</span>
        <h1 className="text-app-title text-app-ink">{words.aspectStep.join(aspectName(aspect))}</h1>
        <span className="flex items-center gap-1.5">
          {aspectOrders.map(({ orderId }) => (
            <Icon key={orderId} name={orderMeaning(orderId)} size={20} />
          ))}
        </span>
        <span className="text-app-label text-app-muted">
          {[
            ...(invite.members === null ? [] : [words.aspectStep.members(invite.members)]),
            words.sharedLink.orders(aspectOrders.map(({ orderName }) => orderName)),
          ].join(" · ")}
        </span>
      </span>
    </section>
  );
};

const InviteLine = ({ invite }: { invite: Invite }) => {
  const order = orders.find(({ orderId }) => orderId === invite.order);
  return (
    <>
      {words.sharedLink.allies}
      {order && <> {words.sharedLink.plays(invite.name, order.fullOrderName)}</>}
    </>
  );
};

const StartAdventure = () => (
  <div className="flex justify-center">
    <AppButton kind="primary" size="lg" icon="play" step to="/">
      {words.sharedLink.play}
    </AppButton>
  </div>
);

const CreateAccount = () => {
  const requestSignIn = useRequestSignIn();
  return (
    <div className="flex flex-col items-center gap-2">
      <AppButton kind="primary" size="lg" icon="play" step onClick={() => requestSignIn()}>
        {words.countdown.create}
      </AppButton>
      <span className="text-app-label text-app-muted">{words.countdown.free}</span>
    </div>
  );
};
