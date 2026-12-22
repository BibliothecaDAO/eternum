import "./profile-view.css";

import { words } from "@/ui/design-system/kit/words";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

import { isAccountStatePrompt } from "@/hooks/context/gameplay-account-sync";
import {
  identityUsername,
  signOutIdentitySession,
  useIdentitySession,
  useIdentitySessionStore,
} from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { AppButton, AppPanel, AppSetting, AppSkeleton, AppSwitch, AppTabs } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { forgetDeviceKey } from "@bibliothecadao/eternum";

import { setAppMusic, useAppMusic } from "../app-music";
import { CosmeticsWorkspace, RealmCosmeticsShortcut } from "../cosmetics/cosmetics-page";
import { COSMETICS_PATH } from "../cosmetics/cosmetics-route";
import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { useRealmsAccount, useRealmsPlayer } from "../herald";
import { NothingHere } from "../not-found";
import { nextOf } from "../return-path";
import { REFERRALS_PATH } from "../referrals/referrals-route";
import { useRequestSignIn } from "../sign-in/connect";
import { AccountCard, SignOut } from "./account-card";
import { DeleteAccount } from "./account-deletion";
import { DevicesCard } from "./devices-page";
import { NotificationsCard } from "./notifications";
import { PayoutWalletPanel } from "./payout-wallet-panel";
import { BoughtPanel, CreditedPanel, GiftCodesPanel } from "./purchases-panel";
import { realmsIdOfPlayerKey } from "./player-route";
import { PlayerCard, ProfileView, RealmsShowcase, RecentGames, useOwnSeasonStanding } from "./profile-view";
import { hubTabFromLocation, PROFILE_TAB_HASH, PURCHASES_ID, type ProfileHubTab } from "./settings-route";
import { useCurrentSeasonReward } from "../value/season-reward-context";
import { WhatsNewRow } from "../news/whats-new-row";
import { ProfilePartnerRows } from "../partners/partner-profile";

type HubEntry = ProfileHubTab | "referrals";

const HUB_TABS: readonly { key: HubEntry; label: string; short: string; icon: IconMeaning; phone?: true }[] = [
  { key: "overview", label: words.profile.overviewTab, short: words.profile.overviewShort, icon: "person" },
  { key: "cosmetics", label: words.cosmetics.title, short: words.cosmetics.title, icon: "crown", phone: true },
  { key: "wallet", label: words.profile.walletTab, short: words.profile.walletShort, icon: "backpack" },
  { key: "referrals", label: words.profile.referralsTab, short: words.profile.referralsShort, icon: "people" },
  { key: "settings", label: words.profile.settings, short: words.profile.settingsShort, icon: "settings" },
];

const TwoStacks = ({ left, right }: { left: ReactNode; right: ReactNode }) => (
  <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-5">{left}</div>
    <div className="flex min-w-0 flex-col gap-5">{right}</div>
  </div>
);

export const ProfilePage = () => {
  const { hash, search } = useLocation();
  const desktop = useLayout() === "desktop";
  const tab = hubTabFromLocation(hash, search);
  if (desktop && tab === "cosmetics") return <Navigate to={COSMETICS_PATH} replace />;
  return (
    <PageFrame title={desktop ? words.app.you : undefined}>
      <SignedInOnly fallback={(card) => <SignedOut card={card} />}>
        {(account) => <AccountHub account={account} tab={tab} />}
      </SignedInOnly>
    </PageFrame>
  );
};

export const SettingsRedirect = () => {
  const { pathname, search, hash } = useLocation();
  const targetHash = hash || (nextOf(search) !== null ? PROFILE_TAB_HASH.wallet : PROFILE_TAB_HASH.settings);
  return <Navigate to={{ pathname: pathname.replace(/\/settings\/?$/, ""), search, hash: targetHash }} replace />;
};

const SignedOut = ({ card }: { card: ReactNode }) => <div className="flex max-w-column flex-col gap-4">{card}</div>;

const useReturnOnceLinked = (returnTo: string | null, payout: string | null) => {
  const navigate = useNavigate();
  const [linkedOnArrival] = useState(payout !== null);
  useEffect(() => {
    if (returnTo && payout && !linkedOnArrival) navigate(returnTo, { replace: true });
  }, [linkedOnArrival, navigate, payout, returnTo]);
};

const AccountHub = ({ account, tab }: { account: string; tab: ProfileHubTab }) => {
  const identity = useIdentitySession();
  const desktop = useLayout() === "desktop";
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const standing = useOwnSeasonStanding(account);
  const reward = useCurrentSeasonReward();
  const waitingReward = reward?.status === "waiting";
  const payout = identity.status === "signed-in" ? payoutAddressOf(identity.session.user) : null;
  useReturnOnceLinked(nextOf(search), payout);
  const tabTop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hash) return;
    const section = document.getElementById(hash.slice(1));
    if (section) section.scrollIntoView({ block: "start" });
    else tabTop.current?.scrollIntoView({ block: "nearest" });
  }, [hash, tab, desktop]);
  if (identity.status !== "signed-in") return null;
  const { session } = identity;
  const openTab = (next: HubEntry) =>
    next === "referrals"
      ? navigate(REFERRALS_PATH)
      : navigate({ hash: PROFILE_TAB_HASH[next], search }, { replace: true });
  const owner = session.user.realmsId;
  const workspace = (
    <div className="you-workspace" data-you-tab={tab}>
      {tab === "overview" && (
        <>
          <ProfilePartnerRows owner={owner} />
          <RealmsShowcase onLinkWallet={() => openTab("wallet")} />
          {!desktop && <RealmCosmeticsShortcut onOpen={() => openTab("cosmetics")} />}
          <RecentGames account={account} own />
        </>
      )}
      {tab === "cosmetics" && <CosmeticsWorkspace />}
      {tab === "wallet" && (
        <TwoStacks
          left={
            <>
              <AppPanel title={words.wallet.payoutWallet} icon="backpack">
                <PayoutWalletPanel
                  wallet={payout}
                  email={session.user.email}
                  reward={reward}
                  onChanged={() => void useIdentitySessionStore.getState().refresh()}
                />
              </AppPanel>
              <GiftCodesPanel owner={owner} />
            </>
          }
          right={
            <div id={PURCHASES_ID} className="flex scroll-mt-4 flex-col gap-5">
              <BoughtPanel owner={owner} />
              <CreditedPanel owner={owner} />
            </div>
          }
        />
      )}
      {tab === "settings" && (
        <TwoStacks
          left={
            <>
              <AccountCard session={session} />
              <div id="devices" className="scroll-mt-4">
                <AppPanel title={words.profile.devices} icon="monitor" flush>
                  <DevicesCard />
                </AppPanel>
              </div>
              <AppPanel flush>
                <AppSetting icon="music" name={words.profile.music} control={<MusicSwitch />} />
              </AppPanel>
              <AppPanel flush>
                <WhatsNewRow />
              </AppPanel>
            </>
          }
          right={
            <>
              <AppPanel title={words.profile.notifications} icon="notifications">
                <NotificationsCard />
              </AppPanel>
              <SignOut />
              <DeleteAccount email={session.user.email} />
            </>
          }
        />
      )}
    </div>
  );
  if (!desktop) {
    return (
      <div className="flex flex-col gap-4" data-you-hub>
        <PlayerCard account={account} own standing={standing} />
        <div>
          <div ref={tabTop} />
          <AppTabs
            label={words.profile.tabsLabel}
            value={tab}
            onChange={openTab}
            tabs={HUB_TABS.map(({ key, short }) => ({ key, label: short, dot: key === "wallet" && waitingReward }))}
          >
            <div className="pt-4">{workspace}</div>
          </AppTabs>
        </div>
      </div>
    );
  }
  return (
    <div className="you-hub" data-you-hub>
      <aside className="you-rail">
        <PlayerCard account={account} own standing={standing} />
        <nav className="you-rail__nav" role="tablist" aria-label={words.profile.tabsLabel}>
          {HUB_TABS.filter((each) => !each.phone).map(({ key, label, icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className="app-tabs__tab you-rail__tab"
              onClick={() => openTab(key)}
            >
              <Icon name={icon} size={20} />
              <span>{label}</span>
              {key === "wallet" && waitingReward && <span data-reward-dot className="reward-dot ml-auto" />}
            </button>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <div ref={tabTop} />
        {workspace}
      </div>
    </div>
  );
};

export const PlayerPage = () => {
  const { player = "" } = useParams();
  const realmsId = realmsIdOfPlayerKey(player);
  return <PageFrame>{realmsId === null ? <NothingHere /> : <PlayerProfile realmsId={realmsId} />}</PageFrame>;
};

const PlayerProfile = ({ realmsId }: { realmsId: string }) => {
  const account = useRealmsAccount(realmsId);
  if (account.isError)
    return <ServiceFailure service="identity" error={account.error} retry={() => void account.refetch()} />;
  return account.data ? <ProfileView account={account.data} own={false} /> : <AppSkeleton rows={4} />;
};

export const SignedInOnly = ({
  fallback,
  children,
}: {
  fallback: (card: ReactNode) => ReactNode;
  children: (account: string, owner: string) => ReactNode;
}) => {
  const identity = useIdentitySession();
  const { data: account } = useRealmsPlayer();
  const removed = isAccountStatePrompt(useAccountStore((store) => store.provisioningError));
  if (identity.status === "loading") return fallback(<AppSkeleton rows={4} />);
  if (identity.status !== "signed-in") return fallback(<SignInCard line={null} verb={words.app.signIn} />);
  if (removed) return fallback(<SignInCard line={words.profile.deviceRemoved} verb={words.app.signIn} />);
  if (identityUsername(identity.session) === null)
    return fallback(
      <div className="flex flex-col gap-4">
        <SignInCard line={null} verb={words.signIn.claimName} />
        <SignOut />
      </div>,
    );
  return account ? children(account, identity.session.user.realmsId) : fallback(<AppSkeleton rows={4} />);
};

const SignInCard = ({ line, verb }: { line: string | null; verb: string }) => {
  const requestSignIn = useRequestSignIn();
  const signIn = async () => {
    if (line) {
      forgetDeviceKey(localStorage);
      await signOutIdentitySession();
    }
    requestSignIn();
  };
  return (
    <AppPanel title={words.signIn.enterHeading} painting="winter-fortress">
      <div className="flex flex-col gap-4">
        {line && <p className="text-app-strong text-app-ink">{line}</p>}
        <AppButton kind="primary" size="lg" icon="person" onClick={() => void signIn()}>
          {verb}
        </AppButton>
      </div>
    </AppPanel>
  );
};

const MusicSwitch = () => {
  const on = useAppMusic();
  return <AppSwitch label={words.profile.music} checked={on} onChange={setAppMusic} />;
};
