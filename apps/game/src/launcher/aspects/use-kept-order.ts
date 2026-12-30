import { type AspectId, ordersOfAspect } from "@bibliothecadao/types";
import { IdentityRequestError, type OrderIntent } from "@realms-world/identity";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import { orderIntentKey, registeredPlayers, useOrderIntent } from "@/shell/play/order-intent";
import type { SeasonOpening } from "@/shell/season";
import { SEASON_CALENDAR_KEY } from "@/shell/season-calendar";
import { useJoinedShare } from "@/shell/share/own-shares";
import { pressedFaction, takePressedFaction } from "@/shell/sign-in/pressed-faction";
import { type AspectOffer, aspectOffer, aspectOfOrder } from "@/ui/features/game-entry/aspect-offer";

import { awaitFactionAnswer, holdFactionRefusal, letFactionAnswerGo } from "./faction-answer";

const isAspectAlreadyChosen = (error: unknown) =>
  error instanceof IdentityRequestError && error.status === 409 && error.code === "aspect_chosen";

const membersOfAspect = (members: OrderIntent["members"]) => (aspect: AspectId) =>
  ordersOfAspect(aspect).reduce((sum, { orderId }) => sum + (members[orderId] ?? 0), 0);

const anyOrderOf = (aspect: AspectId): number => {
  const orders = ordersOfAspect(aspect);
  return orders[Math.floor(Math.random() * orders.length)]!.orderId;
};

export const useKeptOrder = (linked: AspectOffer | null, opening: SeasonOpening | null) => {
  const { owner, intent } = useOrderIntent();
  const joined = useJoinedShare();
  const client = useQueryClient();
  const [picked, setPicked] = useState<AspectId | null>(pressedFaction);
  const keep = useMutation({
    mutationFn: (order: number) => identityClient.chooseOrder(order),
    onMutate: () => {
      if (owner !== null && opening) awaitFactionAnswer(owner, opening);
    },
    onSuccess: (saved) => {
      letFactionAnswerGo(owner);
      client.setQueryData(orderIntentKey(owner), saved);
      setPicked(null);
    },
    onError: (error) => {
      if (!isAspectAlreadyChosen(error)) return letFactionAnswerGo(owner);
      holdFactionRefusal(owner);
      void client.invalidateQueries({ queryKey: orderIntentKey(owner) });
      void client.invalidateQueries({ queryKey: SEASON_CALENDAR_KEY });
      setPicked(null);
    },
  });
  const order = intent.data?.order ?? null;
  const members = intent.data?.members ?? null;
  const offered =
    owner !== null && joined.status === "ready" ? aspectOffer(joined.joined, null) : owner === null ? linked : null;
  const own = order === null ? null : aspectOfOrder(order);
  const chosen = picked ?? own ?? offered?.aspect ?? null;
  const { mutate } = keep;
  const isOwnRead = owner !== null && intent.isSuccess && !intent.isFetching;
  const finishesPress = opening !== null && isOwnRead;
  useEffect(() => {
    const pressed = finishesPress ? takePressedFaction() : null;
    if (pressed === null) return;
    setPicked(own === null ? pressed : null);
    if (own === null) mutate(anyOrderOf(pressed));
  }, [finishesPress, own, mutate]);
  const isReady = chosen !== null && members !== null && !keep.isPending;
  const join = isReady ? () => keep.mutate(anyOrderOf(chosen)) : null;
  const notKept = keep.isError && !isAspectAlreadyChosen(keep.error) && join;
  return {
    owner,
    chosen,
    own,
    offered: own === null ? offered : null,
    membersOf: members && membersOfAspect(members),
    registered: members && registeredPlayers(members),
    pick: (aspect: AspectId) => {
      if (keep.isPending) return;
      keep.reset();
      setPicked(aspect);
    },
    join,
    retry: notKept || (intent.isError ? () => void intent.refetch() : null),
    inviteRetry: joined.status === "failed" ? joined.retry : null,
  };
};
