import { words } from "@/ui/design-system/kit/words";
import { IdentityRequestError, type Session, type SocialProvider } from "@realms-world/identity";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import {
  identityClient,
  identityUsername,
  useIdentitySession,
  useIdentitySessionStore,
} from "@/hooks/context/identity-session";
import { useStandsOverPlace } from "@/launcher/windows/page-beneath";
import { ProfileWindow } from "@/launcher/windows/profile-window";
import { CodeWindow } from "@/launcher/windows/sign-in-code-window";
import { HandoffWindow } from "@/launcher/windows/sign-in-handoff-window";
import { StartWindow } from "@/launcher/windows/sign-in-start-window";
import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { failureSentence, sendCodeFailure, type IdentityAction } from "@/ui/modules/identity/identity-failures";

import { returnPathOf } from "../return-path";
import { claimDefaultName, randomPortrait } from "./default-name";
import { useConnectStore } from "./connect";
import { opensDiscordApp } from "./discord-app";
import { forgetPressedFaction } from "./pressed-faction";
import { useSocialAttempt } from "./social-attempt";
import { forgetSocialStart, pendingSocialStart, rememberSocialStart, type SocialPending } from "./social-pending";

/**
 * The one sign-in flow (spec 02), in the Connect window over whatever page the player is on, the game included; there
 * is no sign-in page. A provider (Google, Apple, Discord, X) or an emailed code, then straight on: a new account takes its suggested name and a
 * portrait by itself (changed later on You), and only when no such name is free does the window ask for one. It opens
 * when a surface asks (the bar's Connect, every Sign in, Play free: useRequestSignIn) and when a sign-in comes back
 * failed (an `error` on the address); once the account carries a name it closes and the player goes on to the asker's
 * `next`, or stays where they were.
 *
 * A provider returns the player to that same page. A phone may finish it in another browser than the one that asked
 * (an iPhone home-screen app's Safari view, the browser a provider's app opens): that browser is not signed in, it
 * shows a one-time code instead, and the provider's step here takes it (apps/realms/server/social-handoff.ts).
 */
export const ConnectFlow = () => {
  const identity = useIdentitySession();
  const session = identity.status === "signed-in" ? identity.session : null;
  const { request, nameDismissed, close } = useConnectStore();
  const returned = useReturnedFailure();
  const refresh = useCallback(() => useIdentitySessionStore.getState().refresh(), []);
  const named = session !== null && identityUsername(session) !== null;
  const [pending, setPending] = useState(pendingSocialStart);
  const endPending = useCallback(() => {
    forgetSocialStart();
    setPending(null);
  }, []);
  // A provider's sign-in that came back failed is over: Connect starts again with the reason.
  useEffect(() => {
    if (returned.line) endPending();
  }, [returned.line, endPending]);
  useGoOnOnceNamed(named, pending, endPending);
  const naming = useDefaultName(session, named, refresh);
  const isOpen = Boolean(request || returned.line || pending);
  const providers = useSignInProviders(identity.status, isOpen);

  if (identity.status === "loading" && !request && !returned.line) return null;
  if (named) return null;
  if (session) {
    if (naming !== "refused" || (nameDismissed && !request)) return null;
    return <NameNewAccount session={session} onClaimed={() => void refresh()} onClose={close} />;
  }
  if (!isOpen) return null;
  const resumed = returned.line ? null : (pending?.provider ?? null);
  return (
    <AnonymousConnect
      key={resumed ?? "start"}
      next={request?.next ?? pending?.next ?? null}
      resumed={resumed}
      returnedFailure={returned.line}
      providers={providers}
      onClose={() => {
        returned.clear();
        forgetPressedFaction();
        endPending();
        close();
      }}
    />
  );
};

export const NameNewAccount = ({
  session,
  onClaimed,
  onClose,
}: {
  session: Session;
  onClaimed: () => void;
  onClose: () => void;
}) => {
  const [firstPortrait] = useState(randomPortrait);
  useStandsOverPlace();
  return (
    <ProfileWindow
      title={words.signIn.yourName}
      user={session.user}
      firstPortrait={firstPortrait}
      onSaved={onClaimed}
      onClose={onClose}
    />
  );
};

type Step =
  | { kind: "start" }
  | { kind: "code"; email: string; expiresAt: number | undefined }
  | { kind: "inApp"; provider: SocialProvider }
  | { kind: "handoff"; provider: SocialProvider };

/**
 * Before a session: a provider, or an email and then its code; after a provider, the code another browser shows, also
 * after the page reloaded while the provider was out (`resumed`). A phone's tap that hands Discord to its app leaves
 * the screen as it was, its button busy (`inApp`): the code step shows once the page comes back from the app, when
 * there can be a code.
 */
const AnonymousConnect = ({
  next,
  resumed,
  returnedFailure,
  providers,
  onClose,
}: {
  next: string | null;
  resumed: SocialProvider | null;
  returnedFailure: string | null;
  providers: readonly SocialProvider[] | null;
  onClose: () => void;
}) => {
  useStandsOverPlace();
  const location = useLocation();
  const applySession = useCallback(
    (session: Parameters<ReturnType<typeof useIdentitySessionStore.getState>["applySession"]>[0]) =>
      useIdentitySessionStore.getState().applySession(session),
    [],
  );
  const [step, setStep] = useState<Step>(resumed ? { kind: "handoff", provider: resumed } : { kind: "start" });
  const { run, running, error, setError } = useIdentityAction(returnedFailure);
  const backFromApp = useCallback(
    () => setStep((now) => (now.kind === "inApp" ? { kind: "handoff", provider: now.provider } : now)),
    [],
  );
  useBackFromProvider(step.kind === "handoff" || step.kind === "inApp", backFromApp);

  // The provider brings the player back to `next`, or to this page; a failure comes back to the same page.
  const returnTo = next ?? returnPathOf(location);
  const appHere = opensDiscordApp();
  const usesDiscordApp = (provider: SocialProvider) => provider === "discord" && appHere;
  // The start screen, also drawn while the Discord app opens: Discord's address is kept ready under it.
  const onStartScreen = step.kind === "start" || step.kind === "inApp";
  const attempt = useSocialAttempt(
    returnTo,
    appHere && onStartScreen && providers?.includes("discord") ? "discord" : null,
  );

  const startProvider = (provider: SocialProvider, out: Step, open: () => void) => {
    rememberSocialStart(provider, next);
    setStep(out);
    open();
  };
  // A provider's website shows its code step at once: a home-screen app's Safari view may cover the page, not hide it.
  const toWebsite = (provider: SocialProvider, address: string) =>
    startProvider(provider, { kind: "handoff", provider }, () => attempt.inBrowser(address));
  // A provider's website is a page load, which needs no tap: it opens once its address comes.
  const openWebsite = (provider: SocialProvider) =>
    void run("social", async () => {
      const address = await attempt.fetch(provider);
      if (address !== null) toWebsite(provider, address);
    });
  // A phone opens the Discord app only from a tap that holds the address; a tap without one asks and opens nothing.
  // An iPhone without the app goes on to the website the same way.
  const openDiscordApp = () => {
    const address = attempt.claim("discord");
    if (address === null) return prepareDiscordApp();
    startProvider("discord", { kind: "inApp", provider: "discord" }, () =>
      attempt.inApp(address, () => toWebsite("discord", address)),
    );
  };
  // A refused ask says why; an answer makes the next tap the one that opens the app.
  const prepareDiscordApp = () =>
    void run("social", async () => {
      await attempt.fetch("discord");
    });
  const continueWith = (provider: SocialProvider) =>
    usesDiscordApp(provider) ? openDiscordApp() : openWebsite(provider);
  // Every way in on the start screen comes through here. While a provider's app is opening, the screen stays with
  // that provider's button busy: any other way ends that sign-in first (its launch, address, saved return and step).
  const choose = (go: () => void) => {
    if (step.kind === "inApp") {
      attempt.end();
      forgetSocialStart();
      setStep({ kind: "start" });
    }
    go();
  };

  const emailCode = (email: string) =>
    void run(
      "send-code",
      async () => {
        setStep({ kind: "code", email, expiresAt: codeExpiry(await identityClient.sendSignInCode(email)) });
      },
      (cause) => sendCodeFailure(providers ?? [], cause),
    );

  if (step.kind === "handoff")
    return (
      <HandoffWindow
        onClose={onClose}
        provider={step.provider}
        checking={running === "handoff"}
        preparing={attempt.asking === step.provider}
        error={error}
        onCode={(code) => run("handoff", async () => applySession(await identityClient.claimSocialHandoff(code)))}
        onRetry={() => continueWith(step.provider)}
        onBrowser={usesDiscordApp(step.provider) ? () => openWebsite("discord") : undefined}
        onTyping={() => setError(null)}
      />
    );
  if (step.kind === "code")
    return (
      <CodeWindow
        onClose={onClose}
        email={step.email}
        expiresAt={step.expiresAt}
        checking={running === "code"}
        sending={running === "send-code"}
        error={error}
        onCode={(code) => run("code", async () => applySession(await identityClient.signInWithCode(step.email, code)))}
        onNewCode={() => emailCode(step.email)}
        onTyping={() => setError(null)}
        onChangeEmail={() => {
          setError(null);
          setStep({ kind: "start" });
        }}
      />
    );
  return (
    <StartWindow
      onClose={onClose}
      sending={running === "send-code" || running === "social"}
      preparing={attempt.asking}
      opening={step.kind === "inApp" ? step.provider : null}
      error={error}
      providers={providers}
      onProvider={(provider) => choose(() => continueWith(provider))}
      onEmail={(email) => choose(() => emailCode(email))}
    />
  );
};

const useSignInProviders = (
  identity: ReturnType<typeof useIdentitySession>["status"],
  isOpen: boolean,
): readonly SocialProvider[] | null => {
  const asks = identity === "anonymous" || (isOpen && identity !== "signed-in");
  const [known, setKnown] = useState<readonly SocialProvider[] | null>(opensThirdPartySignIn() ? null : []);
  const [couldNotRead, setCouldNotRead] = useState(false);
  useEffect(() => {
    setCouldNotRead(false);
    if (!asks || known) return;
    let active = true;
    identityClient.availableSignInProviders().then(setKnown, () => active && setCouldNotRead(isOpen));
    return () => {
      active = false;
    };
  }, [asks, isOpen, known]);
  return known ?? (couldNotRead ? [] : null);
};

/**
 * A sign-in that came back failed: the identity service returns a provider's refusals to the page with an `error` on
 * its address. It is read once, as the start step's line, and taken off the address so a reload does not show it again.
 */
const useReturnedFailure = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get("error");
    if (!code) return;
    setLine(failureSentence("social", new IdentityRequestError(400, code)));
    params.delete("error");
    params.delete("error_description");
    const search = params.toString();
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : "", hash: location.hash },
      { replace: true },
    );
  }, [location, navigate]);
  return { line, clear: () => setLine(null) };
};

/**
 * While a provider is out: back on this page, the session is read again, since it may have finished in another tab of
 * this same browser (a provider's app opens a new one), and that signs this page in too; `onBack` moves the window on.
 */
const useBackFromProvider = (waiting: boolean, onBack: () => void) => {
  useEffect(() => {
    if (!waiting) return;
    const back = () => {
      if (document.visibilityState !== "visible") return;
      void useIdentitySessionStore.getState().refresh();
      onBack();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pageshow", back);
    };
  }, [onBack, waiting]);
};

/**
 * A new account names itself once per session (claimDefaultName), then the session is read again so it carries the
 * name. "refused" when no default name could be saved: the name step asks the player.
 */
const useDefaultName = (session: Session | null, named: boolean, refresh: () => Promise<unknown>) => {
  const [state, setState] = useState<"naming" | "refused">("naming");
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!session || named || tried.current === session.user.id) return;
    tried.current = session.user.id;
    setState("naming");
    void claimDefaultName(session).then((saved) => (saved ? refresh() : setState("refused")));
  }, [session, named, refresh]);
  return state;
};

/**
 * Once the account carries a name, the request ends and the player goes on to where the asker, or the provider's
 * sign-in that brought them back, was taking them.
 */
const useGoOnOnceNamed = (named: boolean, pending: SocialPending | null, endPending: () => void) => {
  const navigate = useNavigate();
  const location = useLocation();
  const request = useConnectStore((state) => state.request);
  const close = useConnectStore((state) => state.close);
  useEffect(() => {
    if (!named || (!request && !pending)) return;
    const next = request?.next ?? pending?.next ?? null;
    close();
    endPending();
    if (next) forgetPressedFaction();
    if (next && next !== `${location.pathname}${location.search}${location.hash}`) navigate(next);
  }, [close, endPending, location, named, navigate, pending, request]);
};

/**
 * When the sent code stops working, as the identity Worker stored it (whole seconds, never later than the Worker's
 * instant). A Worker that does not return it yet leaves it unknown.
 */
const codeExpiry = (sent: { expires_at?: number }): number | undefined =>
  sent.expires_at === undefined ? undefined : Math.floor(sent.expires_at);

/** Runs one identity action at a time; its name is the step its button shows, a failure the one line under it. */
const useIdentityAction = (initialError: string | null) => {
  const [running, setRunning] = useState<IdentityAction | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const busy = useRef(false);
  useEffect(() => {
    setError(initialError);
  }, [initialError]);
  const run = useCallback(
    async (
      action: IdentityAction,
      body: () => Promise<void>,
      refusal = (cause: unknown) => failureSentence(action, cause),
    ): Promise<boolean> => {
      if (busy.current) return false;
      busy.current = true;
      setRunning(action);
      setError(null);
      try {
        await body();
        return true;
      } catch (cause) {
        setError(refusal(cause));
        return false;
      } finally {
        busy.current = false;
        setRunning(null);
      }
    },
    [],
  );
  return { run, running, error, setError };
};
