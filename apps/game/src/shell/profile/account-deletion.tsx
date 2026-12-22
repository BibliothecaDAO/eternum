import { words } from "@/ui/design-system/kit/words";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { forgetRememberedWallet, useDefaultWallet } from "@/hooks/context/default-wallet";
import { deleteIdentityAccount } from "@/hooks/context/identity-session";
import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { failureSentence } from "@/ui/modules/identity/identity-failures";

import { ShellWindow } from "../frame/shell-window";
import { Loading } from "../loading";
import { WalletUnread } from "../value/wallet-unread";
import { EmailCodeBoxes, useEmailCode } from "./email-code";
import { DELETE_ACCOUNT_ID, WALLET_PATH } from "./settings-route";
import { HoldingRow, useHoldings } from "./wallet-holdings";

/**
 * Delete account, Settings' last row (Apple 5.1.1(v), Google Play's account deletion policy): it opens the app's sheet,
 * which says what is deleted and what stays before anything is asked, then deletes the account with an emailed code.
 */
export const DeleteAccount = ({ email }: { email: string }) => {
  const [open, setOpen] = useState(false);
  return (
    <div id={DELETE_ACCOUNT_ID} className="scroll-mt-4 border-t border-app-line pt-5">
      <AppButton kind="danger" icon="trash" className="w-full" onClick={() => setOpen(true)}>
        {words.accountDeletion.title}
      </AppButton>
      {open && (
        <ShellWindow title={words.accountDeletion.title} onClose={() => setOpen(false)}>
          <DeletionSheet email={email} />
        </ShellWindow>
      )}
    </div>
  );
};

/** What deletion does, then the step that confirms it: a code is sent only once the player asks for one. */
const DeletionSheet = ({ email }: { email: string }) => {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-3 py-2">
      <AppNotice tone="bad" line={words.accountDeletion.intro} />
      <Consequences title={words.accountDeletion.goesTitle} lines={words.accountDeletion.goes} />
      <Consequences title={words.accountDeletion.staysTitle} lines={words.accountDeletion.stays} />
      <LeftInWallet />
      {confirming ? (
        <DeletionCode email={email} />
      ) : (
        <AppButton kind="danger" icon="mail" className="w-full" onClick={() => setConfirming(true)}>
          {words.accountDeletion.sendCode}
        </AppButton>
      )}
    </div>
  );
};

const LeftInWallet = () => {
  const { wallet, failed, retry } = useDefaultWallet();
  if (failed) return <WalletUnread onRetry={retry} />;
  if (wallet === undefined) return <Loading />;
  return wallet && <LeftAt address={wallet.address} />;
};

const LeftAt = ({ address }: { address: string }) => {
  const navigate = useNavigate();
  const { holdings, pending, unread, retry } = useHoldings(address);
  const held = holdings.filter(({ balance }) => balance > 0n);
  if (pending.length > 0) return <Loading />;
  return (
    <>
      {held.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-app-strong text-app-ink">{words.accountDeletion.walletHolds}</h3>
          {held.map((holding) => (
            <HoldingRow key={holding.key} holding={holding} />
          ))}
          <AppButton kind="primary" icon="arrow-right" className="w-full" onClick={() => navigate(WALLET_PATH)}>
            {words.wallet.send}
          </AppButton>
        </section>
      )}
      {unread && <WalletUnread onRetry={retry} />}
    </>
  );
};

const Consequences = ({ title, lines }: { title: string; lines: readonly string[] }) => (
  <section className="flex flex-col gap-1.5">
    <h3 className="text-app-strong text-app-ink">{title}</h3>
    <ul className="list-disc space-y-1 pl-5 text-app-body text-app-muted">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  </section>
);

/** The emailed code deletes the account the moment its sixth digit lands; the player lands on Play, signed out. */
const DeletionCode = ({ email }: { email: string }) => {
  const navigate = useNavigate();
  const entry = useEmailCode(
    email,
    async (code) => {
      await deleteIdentityAccount(code);
      forgetRememberedWallet();
      navigate("/", { replace: true });
    },
    (cause) => failureSentence("delete", cause),
  );
  return (
    <>
      <p className="text-app-body text-app-ink">{words.accountDeletion.confirm}</p>
      <EmailCodeBoxes entry={entry} />
      {entry.error && <p className="text-app-body text-app-bad">{entry.error}</p>}
      <span>
        <AppButton kind="quiet" icon="refresh" onClick={entry.resend}>
          {words.wallet.newCode}
        </AppButton>
      </span>
    </>
  );
};
