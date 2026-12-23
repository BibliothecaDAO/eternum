import { type AspectId, ordersOfAspect } from "@bibliothecadao/types";
import { IdentityRequestError, type OrderIntent } from "@realms-world/identity";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import { orderIntentKey, registeredPlayers, useOrderIntent } from "@/shell/play/order-intent";
import { useJoinedShare } from "@/shell/share/own-shares";
import { type AspectOffer, aspectOffer, aspectOfOrder, preselectedAspect } from "@/ui/features/game-entry/aspect-offer";

import type { AspectChoice } from "./aspect-row";
import type { OrderWindowFacts } from "./order-window";

const isAspectAlreadyChosen = (error: unknown) =>
  error instanceof IdentityRequestError && error.status === 409 && error.code === "aspect_chosen";

const membersOfAspect = (members: OrderIntent["members"]) => (aspect: AspectId) =>
  ordersOfAspect(aspect).reduce((sum, { orderId }) => sum + (members[orderId] ?? 0), 0);

export const useKeptOrder = (signIn: (() => void) | null, linked: AspectOffer | null) => {
  const { owner, intent } = useOrderIntent();
  const joined = useJoinedShare();
  const client = useQueryClient();
  const [asked, setAsked] = useState<{ aspect: AspectId; picked: number | null } | null>(null);
  const keep = useMutation({
    mutationFn: (order: number) => identityClient.chooseOrder(order),
    onSuccess: (saved) => {
      client.setQueryData(orderIntentKey(owner), saved);
      setAsked(null);
    },
    onError: (error) => {
      if (!isAspectAlreadyChosen(error)) return;
      void client.invalidateQueries({ queryKey: orderIntentKey(owner) });
      setAsked(null);
    },
  });
  const kept = intent.data?.order ?? null;
  const members = intent.data?.members ?? null;
  const offered =
    owner !== null && joined.status === "ready" ? aspectOffer(joined.joined, null) : owner === null ? linked : null;
  const own = kept === null ? null : aspectOfOrder(kept);
  const open = (aspect: AspectId) => {
    keep.reset();
    setAsked({ aspect, picked: own === aspect ? kept : null });
  };
  const picked = asked?.picked ?? null;
  const send = picked === null ? null : () => keep.mutate(picked);
  const suggested =
    owner === null || joined.status === "loading"
      ? own
      : preselectedAspect(own, offered, members && membersOfAspect(members));
  const choice: AspectChoice = {
    chosen: own ?? offered?.aspect ?? null,
    offered: own === null ? offered : null,
    choose: signIn ?? (members === null ? null : open),
    order: kept,
    members: members && membersOfAspect(members),
  };
  const window: OrderWindowFacts | null = asked && {
    ...asked,
    bindsForTheSeason: false,
    members,
    pick: (order) => setAsked({ ...asked, picked: order }),
    confirm: { sending: keep.isPending, retry: keep.isError ? send : null, press: send },
    close: () => setAsked(null),
  };
  const failed = intent.isError ? intent : null;
  const failure = failed && { error: failed.error, retry: () => void failed.refetch() };
  const openSuggested = suggested === null || members === null ? (failure?.retry ?? null) : () => open(suggested);
  return {
    choice,
    window,
    registered: members && registeredPlayers(members),
    ask: signIn ?? openSuggested,
    isKept: kept !== null,
    failure,
    inviteRetry: joined.status === "failed" ? joined.retry : null,
  };
};
