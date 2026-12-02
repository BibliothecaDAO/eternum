import { UNKNOWN } from "@bibliothecadao/types";
import { KEEP, PROFILE_WORDS, SIGN_IN_PROVIDER_NAMES, SIGN_IN_WORDS } from "@/ui/design-system/kit/words";
import { nameRuleViolation, SOCIAL_PROVIDERS, type Session } from "@realms-world/identity";
import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  identityClient,
  identityUsername,
  signOutIdentitySession,
  useIdentitySessionStore,
} from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { AppButton, AppDialog, AppPanel, AppSetting } from "@/ui/design-system/kit/app-elements";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { useLayout } from "../frame/layout";
import { ShellWindow } from "../frame/shell-window";
import { PlayerName } from "@/ui/design-system/kit/player-name";
import { failureSentence, nameRefusal } from "@/ui/modules/identity/identity-failures";

import { FailureLine } from "../sign-in/failure-line";
import { NameField, PortraitGrid } from "../sign-in/fields";
import { SIGN_IN_PROVIDER_MARKS } from "../sign-in/provider-marks";

type Open = "name" | "portrait" | null;

export const AccountCard = ({ session }: { session: Session }) => {
  const account = useAccountStore((state) => state.account?.address);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const done = () => {
    close();
    void useIdentitySessionStore.getState().refresh();
  };
  const { card, leaveName } = useNameFocusReturn(open);
  return (
    <div ref={card} className="flex flex-col gap-4">
      <AppPanel title={PROFILE_WORDS.account} icon="person" flush>
        {open === "name" ? (
          <NameRow
            current={identityUsername(session) ?? session.user.suggestedName ?? ""}
            onDone={leaveName(done)}
            onCancel={leaveName(close)}
          />
        ) : (
          <AppSetting
            icon="person"
            name={PROFILE_WORDS.name}
            value={account ? <PlayerName account={account} /> : (identityUsername(session) ?? UNKNOWN)}
            onClick={() => setOpen("name")}
          />
        )}
        <AppSetting icon="edit" name={PROFILE_WORDS.portrait} onClick={() => setOpen("portrait")} />
        <AppSetting icon="lock" name={PROFILE_WORDS.signInMethods} value={<SignInMethods session={session} />} />
      </AppPanel>
      {open === "portrait" && (
        <ShellWindow title={PROFILE_WORDS.portrait} onClose={close}>
          <PortraitSheet current={session.user.image ?? null} onDone={done} />
        </ShellWindow>
      )}
    </div>
  );
};

/**
 * The name's row has the keyboard's focus back once its edit closes (claimed or put back): the edit took the row's
 * place, so the focus it held would otherwise fall to the page. The Name row leads the Account panel.
 */
const useNameFocusReturn = (open: Open) => {
  const card = useRef<HTMLDivElement>(null);
  const left = useRef(false);
  useEffect(() => {
    if (open !== null || !left.current) return;
    left.current = false;
    card.current?.querySelector<HTMLElement>("button.app-row")?.focus();
  }, [open]);
  const leaveName = (after: () => void) => () => {
    left.current = true;
    after();
  };
  return { card, leaveName };
};

export const SignOut = () => {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <AppButton kind="secondary" icon="exit" onClick={() => setAsking(true)}>
        {PROFILE_WORDS.signOut}
      </AppButton>
      {asking && (
        <AppDialog
          title={PROFILE_WORDS.signOutAsk}
          onClose={() => setAsking(false)}
          actions={
            <>
              <AppButton kind="quiet" onClick={() => setAsking(false)}>
                {KEEP}
              </AppButton>
              <AppButton kind="secondary" onClick={() => void signOutIdentitySession().catch(reportSignOutFailure)}>
                {PROFILE_WORDS.signOut}
              </AppButton>
            </>
          }
        >
          {PROFILE_WORDS.signOutCost}
        </AppDialog>
      )}
    </>
  );
};

/** How the player signs in: each provider linked to the account, and an email code, as the identity service lists them. */
const SignInMethods = ({ session }: { session: Session }) => {
  const [providers, setProviders] = useState<string[] | null>(null);
  useEffect(() => {
    let active = true;
    identityClient.listSignInProviders().then(
      (listed) => active && setProviders(listed),
      (cause: unknown) => {
        console.error("identity_sign_in_methods_failed", cause);
        if (active) setProviders([]);
      },
    );
    return () => {
      active = false;
    };
  }, [session.user.id]);
  if (providers === null) return UNKNOWN;
  const methods: { icon: IconMeaning; name: string }[] = [
    ...SOCIAL_PROVIDERS.filter((provider) => providers.includes(provider)).map((provider) => ({
      icon: SIGN_IN_PROVIDER_MARKS[provider],
      name: SIGN_IN_PROVIDER_NAMES[provider],
    })),
    ...(session.user.emailVerified ? [{ icon: "mail" as const, name: PROFILE_WORDS.email }] : []),
  ];
  if (methods.length === 0) return UNKNOWN;
  return (
    <span className="flex items-center gap-2" data-sign-in-methods>
      {methods.map((method) => (
        <span key={method.name} role="img" aria-label={method.name} title={method.name} className="flex">
          <Icon name={method.icon} size={20} />
        </span>
      ))}
    </span>
  );
};

/**
 * The name edited in its own row: the field in the name's place, Claim name at its end; Enter claims, and Escape or a
 * press anywhere outside the row puts it back as it was (a phone's keyboard has no Escape; a press beside a sheet closes
 * it the same way).
 */
const NameRow = ({ current, onDone, onCancel }: { current: string; onDone: () => void; onCancel: () => void }) => {
  const phone = useLayout() === "phone";
  // The field takes the focus the row held, so the keyboard edits the name at once.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector("input")?.focus();
  }, []);
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      if (form.current && event.target instanceof Node && !form.current.contains(event.target)) onCancel();
    };
    document.addEventListener("pointerdown", onPress, true);
    return () => document.removeEventListener("pointerdown", onPress, true);
  }, [onCancel]);
  const [name, setName] = useState(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = nameRuleViolation(name.trim()) === null;
  // Nothing to claim until the name changes: the one held is already the player's (qa-app-1 P3-6).
  const changed = name.trim() !== current;
  const claim = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await identityClient.updateUser({ name: name.trim() });
      onDone();
    } catch (cause) {
      setError(nameRefusal(cause));
    } finally {
      setSaving(false);
    }
  };
  const claimButton = (
    <AppButton
      kind="primary"
      type="submit"
      icon="check"
      disabled={!valid || !changed}
      busy={saving ? SIGN_IN_WORDS.saving : undefined}
    >
      {SIGN_IN_WORDS.claimName}
    </AppButton>
  );
  // A phone's row is too narrow for the field and the verb side by side: the verb stands under the field.
  return (
    <form
      ref={form}
      onSubmit={(event) => void claim(event)}
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
      className="app-row items-start"
      data-own
    >
      <span className="app-row__lead pt-7">
        <Icon name="person" size={26} />
      </span>
      <span className="app-row__words gap-2">
        <NameField
          name={name}
          onName={(value) => {
            setError(null);
            setName(value);
          }}
        />
        <FailureLine line={error} />
        {phone && claimButton}
      </span>
      {!phone && <span className="app-row__trail pt-6">{claimButton}</span>}
    </form>
  );
};

const PortraitSheet = ({ current, onDone }: { current: string | null; onDone: () => void }) => {
  const [error, setError] = useState<string | null>(null);
  const choose = async (portrait: string) => {
    setError(null);
    try {
      await identityClient.updateUser({ image: portrait });
      onDone();
    } catch (cause) {
      setError(failureSentence("portrait", cause));
    }
  };
  return (
    <div className="flex flex-col gap-3 py-2">
      <PortraitGrid chosen={current ?? ""} onChoose={(portrait) => void choose(portrait)} />
      <FailureLine line={error} />
    </div>
  );
};

const reportSignOutFailure = (cause: unknown) =>
  console.error("identity_sign_out_failed", { error: cause instanceof Error ? cause.message : cause });
