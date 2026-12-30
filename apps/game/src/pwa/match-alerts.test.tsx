import type { Session } from "@realms-world/identity";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useNotificationPreferenceStore } from "@/hooks/use-notification-preferences";

import { MatchAlerts } from "./match-alerts";

const PLAYER = {
  session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
  user: { id: "u", realmsId: "0x7", name: "Maelis", email: "you@mail.test", address: null },
} as unknown as Session;

afterEach(() => {
  useIdentitySessionStore.getState().applySession(null);
  vi.restoreAllMocks();
});

it("holds the signed-in player's own alert choices in a match, once it knows who plays", async () => {
  const saved = { owner: "0x7", choices: {}, revision: 3 };
  vi.spyOn(identityClient, "getSession").mockImplementation(() => new Promise(() => {}));
  const read = vi.spyOn(identityClient, "getNotificationPreferences").mockResolvedValue(saved);
  useIdentitySessionStore.setState({ status: "loading", session: null, error: null });
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<MatchAlerts />));
  try {
    expect(read).not.toHaveBeenCalled();
    await act(async () => useIdentitySessionStore.getState().applySession(PLAYER));
    expect(useNotificationPreferenceStore.getState()).toMatchObject({ owner: "0x7", status: "ready", saved });
  } finally {
    await act(async () => root.unmount());
  }
});
