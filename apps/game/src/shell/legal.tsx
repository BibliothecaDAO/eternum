import { APP_HOST, DOCS_ADDRESS } from "@/config/app-address";
import { words } from "@/ui/design-system/kit/words";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "@realms-world/value-ledger/payout-wallet";
import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { communityPlace } from "./community";
import { LEGAL_PAGES } from "./frame/legal-pages";
import { useLayout } from "./frame/layout";
import { PageFrame } from "./frame/page-frame";
import { ageOf } from "./play/ages";
import { PREREGISTRATION, prizeText } from "./play/preregistration-prizes";
import { ACCOUNT_DELETION_PAGE, DELETE_ACCOUNT_PATH } from "./profile/settings-route";
import { SHELL_ROUTE_PATHS } from "./shell-routes";
import { AppPanel } from "@/ui/design-system/kit/app-elements";
import { STARKNET_WALLET_NAME_LIST } from "@/ui/modules/identity/starknet-wallets";

/** The terms, the privacy policy and the credits: static text, so the shell serves it with no game module. */

interface LegalSection {
  title: string;
  body: ReactNode;
}

const ExternalLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-app-accent underline">
    {children}
  </a>
);

const DISCORD = communityPlace("Discord").href;
const GITHUB = communityPlace("GitHub").href;
const DOCS_HOST = new URL(DOCS_ADDRESS).host;
const FRONTIER = ageOf("frontier").name;
const WALLET_CHANGE_HOURS = PAYOUT_WALLET_CHANGE_SECONDS / 3600;

const CONTACT = (
  <>
    <ul>
      <li>
        Discord: <ExternalLink href={DISCORD}>{DISCORD.replace("https://", "")}</ExternalLink>
      </li>
      <li>
        GitHub: <ExternalLink href={GITHUB}>{GITHUB.replace("https://", "")}</ExternalLink>
      </li>
    </ul>
  </>
);

/**
 * A legal page (spec 13): plain reading with Back, its date, and numbered sections; no art. The desktop keeps the
 * sections' list beside the reading column, links the other legal pages, and ends on the footer.
 */
const LegalPage = ({ title, updated, sections }: { title: string; updated: string; sections: LegalSection[] }) => {
  const desktop = useLayout() === "desktop";
  const reading = (
    <article className="flex max-w-prose flex-col gap-5" data-reading>
      <p className="flex items-center gap-2 text-app-label text-app-muted">
        <SemanticIcon name="clock" size={18} />
        {words.news.updated} {updated}
        {desktop && <OtherLegalPages title={title} />}
      </p>
      {sections.map((section, index) => (
        <section key={section.title} id={sectionId(index)} className="scroll-mt-6">
          <h2 className="mb-2 text-app-heading text-app-ink">
            {index + 1}. {section.title}
          </h2>
          <div className="space-y-3 text-app-body text-app-ink [&_li]:mb-1 [&_ul]:list-disc [&_ul]:pl-5">
            {section.body}
          </div>
        </section>
      ))}
    </article>
  );
  return (
    <PageFrame title={title}>
      {desktop ? (
        <div className="grid grid-cols-[20rem_minmax(0,theme(maxWidth.prose))] justify-center gap-10">
          <Contents title={title} sections={sections} />
          {reading}
        </div>
      ) : (
        <div className="mx-auto max-w-prose">{reading}</div>
      )}
    </PageFrame>
  );
};

const sectionId = (index: number) => `section-${index + 1}`;

/** The sections as a list beside the reading column, staying in view under the top bar (68 px) while it scrolls. */
const Contents = ({ title, sections }: { title: string; sections: LegalSection[] }) => (
  <nav aria-label={title} className="sticky top-[92px] self-start">
    <AppPanel icon="guide" title={title}>
      {sections.map((section, index) => (
        <a
          key={section.title}
          href={`#${sectionId(index)}`}
          className="flex min-h-10 items-center gap-3 rounded-lg px-1 text-app-body text-app-ink hover:bg-app-hover"
        >
          <span className="w-6 text-right text-app-strong tabular-nums text-app-muted">{index + 1}</span>
          {section.title}
        </a>
      ))}
    </AppPanel>
  </nav>
);

const OtherLegalPages = ({ title }: { title: string }) => (
  <span className="ml-auto flex gap-4">
    {LEGAL_PAGES.filter((page) => page.word !== title).map((page) => (
      <Link key={page.to} to={page.to} className="text-app-label text-app-accent hover:text-app-gold">
        {page.word}
      </Link>
    ))}
  </span>
);

const TERMS: LegalSection[] = [
  {
    title: "Acceptance of Terms",
    body: (
      <>
        <p>
          By accessing or using Realms, the game at {APP_HOST} with its guides at {DOCS_HOST}, and its associated
          services, games, and smart contracts (collectively, the "Services"), you agree to be bound by these Terms of
          Service ("Terms"). The Services are operated by BibliothecaDAO and its contributors.
        </p>
        <p>If you do not agree to these Terms, do not use the Services.</p>
      </>
    ),
  },
  {
    title: "Eligibility",
    body: (
      <ul>
        <li>You must be at least 18 years of age to use the Services.</li>
        <li>
          You must not be located in, or a resident of, any jurisdiction where access to blockchain-based services or
          digital assets is prohibited.
        </li>
        <li>You are responsible for ensuring compliance with all applicable laws in your jurisdiction.</li>
      </ul>
    ),
  },
  {
    title: "Description of Services",
    body: (
      <>
        <p>Realms provides a web app to play on-chain games. The Services include:</p>
        <ul>
          <li>The games, their seasons, results and leaderboards</li>
          <li>Your Realms account: sign-in, your player name, your devices and chat</li>
          <li>$LORDS entries, chests and prizes, paid to the payout wallet you link</li>
          <li>The game guides at {DOCS_HOST}</li>
        </ul>
      </>
    ),
  },
  {
    title: "Blockchain Interactions",
    body: (
      <>
        <p>
          <strong>Irreversibility.</strong> Transactions submitted to blockchain networks are irreversible. Once
          confirmed, they cannot be cancelled, reversed, or refunded. You are solely responsible for reviewing
          transaction details before confirming.
        </p>
        <p>
          <strong>Gas Fees.</strong> Blockchain transactions require gas fees paid in the native token of the network
          (e.g., ETH on Ethereum, STRK on Starknet). These fees are paid to network validators, not to us.
        </p>
        <p>
          <strong>Smart Contract Risk.</strong> The Services interact with smart contracts deployed on public
          blockchains. While these contracts are open-source and auditable, they may contain bugs or vulnerabilities.
          You interact with smart contracts at your own risk.
        </p>
        <p>
          <strong>Wallet Security.</strong> You are responsible for maintaining the security of your wallet and private
          keys. We never have access to your private keys and cannot recover lost funds.
        </p>
      </>
    ),
  },
  {
    title: "$LORDS Token and Digital Assets",
    body: (
      <>
        <p>
          $LORDS is a utility token used within the Realms ecosystem for game entry, marketplace transactions,
          governance, and staking. By using $LORDS or any digital assets through our Services:
        </p>
        <ul>
          <li>You acknowledge that digital assets are volatile and may lose value.</li>
          <li>
            You understand that we do not guarantee the value, liquidity, or transferability of any digital asset.
          </li>
          <li>
            You accept that game rewards, staking yields, and other incentives are subject to change based on protocol
            mechanics and DAO governance.
          </li>
        </ul>
        <p>
          <strong>Payouts.</strong> {FRONTIER} payouts go to the payout wallet you link. Each payout is made only once
          its checks pass, so any payout may wait or be refused. A wallet's {FRONTIER} payouts start{" "}
          {WALLET_CHANGE_HOURS} hours after it is linked, your first wallet included. A wallet that replaces another,
          including one linked after unlinking, also waits {WALLET_CHANGE_HOURS} hours from when its first {FRONTIER}{" "}
          payout is requested. If no wallet is linked {WALLET_CHANGE_HOURS} hours before a {FRONTIER} season's claim
          deadline, its unpaid $LORDS return to the treasury.
        </p>
      </>
    ),
  },
  {
    title: "Game Rules and Fair Play",
    body: (
      <>
        <p>When participating in on-chain games you agree to:</p>
        <ul>
          <li>Abide by the rules and mechanics of each game as defined by its smart contracts</li>
          <li>Not exploit bugs, vulnerabilities, or unintended behaviors for unfair advantage</li>
          <li>Report any discovered vulnerabilities through responsible disclosure to the development team</li>
          <li>Accept that game outcomes determined by on-chain execution are final</li>
        </ul>
        <p>
          AI agents used in games (e.g., Blitz) must operate within the parameters defined by each game's protocol. Use
          of agents that circumvent game rules may result in disqualification.
        </p>
      </>
    ),
  },
  {
    title: "DAO Governance",
    body: (
      <p>
        BibliothecaDAO governs aspects of the Realms ecosystem through on-chain and off-chain voting. Participation in
        governance is voluntary. Governance decisions are executed according to the DAO's established processes and
        smart contract logic.
      </p>
    ),
  },
  {
    title: "Intellectual Property",
    body: (
      <>
        <p>
          The Realms app's design, branding, and original content are the property of BibliothecaDAO and its
          contributors. Game source code is open-source and available under the respective licenses published in each
          game's repository.
        </p>
        <p>
          Loot, Realms, and related NFT assets are community-owned. Ownership of NFTs grants you rights as defined by
          their respective smart contracts and community norms.
        </p>
      </>
    ),
  },
  {
    title: "Prohibited Conduct",
    body: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>Use the Services for money laundering, terrorist financing, or other illegal activities</li>
          <li>Attempt to interfere with, disrupt, or attack the Services or underlying smart contracts</li>
          <li>Impersonate other users, DAO members, or project contributors</li>
          <li>Scrape, harvest, or collect user data without authorization</li>
          <li>
            Use automated systems to manipulate game outcomes or governance votes outside of permitted agent frameworks
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Disclaimers",
    body: (
      <>
        <p>
          THE SERVICES ARE PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS OR
          IMPLIED. WE DO NOT WARRANT THAT THE SERVICES WILL BE UNINTERRUPTED, ERROR-FREE, OR SECURE.
        </p>
        <p>
          WE ARE NOT RESPONSIBLE FOR ANY LOSSES ARISING FROM BLOCKCHAIN NETWORK FAILURES, SMART CONTRACT BUGS, WALLET
          COMPROMISES, TOKEN PRICE FLUCTUATIONS, OR YOUR FAILURE TO SECURE YOUR PRIVATE KEYS.
        </p>
      </>
    ),
  },
  {
    title: "Limitation of Liability",
    body: (
      <p>
        TO THE MAXIMUM EXTENT PERMITTED BY LAW, BIBLIOTHECADAO AND ITS CONTRIBUTORS SHALL NOT BE LIABLE FOR ANY
        INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING FROM YOUR USE OF THE SERVICES,
        INCLUDING BUT NOT LIMITED TO LOSS OF FUNDS, DATA, OR PROFITS.
      </p>
    ),
  },
  {
    title: "Indemnification",
    body: (
      <p>
        You agree to indemnify and hold harmless BibliothecaDAO and its contributors from any claims, damages, losses,
        or expenses arising from your use of the Services or violation of these Terms.
      </p>
    ),
  },
  {
    title: "Modifications",
    body: (
      <p>
        We reserve the right to modify these Terms at any time. Material changes will be communicated by updating the
        "Last updated" date. Continued use of the Services after changes constitutes acceptance of the revised Terms.
      </p>
    ),
  },
  {
    title: "Severability",
    body: (
      <p>
        If any provision of these Terms is found to be unenforceable, the remaining provisions shall continue in full
        force and effect.
      </p>
    ),
  },
  {
    title: "Contact",
    body: (
      <>
        <p>For questions about these Terms, reach us through:</p>
        {CONTACT}
      </>
    ),
  },
];

const PRIVACY: LegalSection[] = [
  {
    title: "Introduction",
    body: (
      <>
        <p>
          Realms ("we," "us," or "our") is operated by BibliothecaDAO. This Privacy Policy explains how we collect, use,
          and protect information when you use the game at {APP_HOST}, its guides at {DOCS_HOST} and related services
          (collectively, the "Services").
        </p>
        <p>
          Our Services interact with public blockchain networks (primarily Starknet and Ethereum). On-chain transactions
          are public by design and are not covered by this policy.
        </p>
      </>
    ),
  },
  {
    title: "Information We Collect",
    body: (
      <>
        <p>
          <strong>Information you provide</strong>
        </p>
        <ul>
          <li>
            Your email address, from a sign-in code or from Discord; with Discord, also your Discord account's ID and
            username
          </li>
          <li>The player name you choose</li>
          <li>The payout wallet address you link</li>
          <li>The chat messages you send</li>
          <li>Communications you send us (e.g., support requests via Discord)</li>
        </ul>
        <p>
          <strong>Information collected automatically</strong>
        </p>
        <ul>
          <li>Your IP address and your browser's user agent, stored with each sign-in session</li>
          <li>
            When a tap or a key press takes more than a second to answer: the button or the key, the page, the game
            command it sent, how long each step took, the part of the app that was busy and whether you use a touch
            screen. What you type in a field is never sent. The report does not name your account. We use it to find and
            fix slow buttons.
          </li>
          <li>
            When you first leave or switch away from a game: whether it was drawn with WebGPU or WebGL and why, whether
            you play on a phone or a computer, how long it took to start, how many frames it drew, how many of them were
            slow and how long the longest took. The report does not name your account. We use it to make the game start
            faster and run more smoothly.
          </li>
        </ul>
        <p>
          <strong>Blockchain data</strong>
        </p>
        <p>
          When you interact with on-chain games or contracts, your wallet address and transaction history are recorded
          on the public blockchain. This data is inherently public and immutable. We may index and display this data
          within our Services.
        </p>
      </>
    ),
  },
  {
    title: "How We Use Your Information",
    body: (
      <>
        <ul>
          <li>Provide, maintain, and improve our Services</li>
          <li>Display game data, leaderboards, and treasury information</li>
          <li>Detect and prevent fraud or abuse</li>
          <li>
            Find several accounts of one person before a prize draw, by comparing their email addresses, browsers and
            devices
          </li>
          <li>Email you your sign-in codes, and a notice when your payout wallet changes</li>
          <li>Comply with legal obligations</li>
        </ul>
        <p>
          We may occasionally email you news about seasons you can play. Every such email has a link to stop them, and
          you can also ask us to stop them through the contacts below.
        </p>
      </>
    ),
  },
  {
    title: "Information Sharing",
    body: (
      <>
        <p>We do not sell your personal information. We may share data in the following circumstances:</p>
        <ul>
          <li>
            <strong>Service Providers:</strong> Infrastructure providers that help us operate the Services, such as
            hosting and email delivery
          </li>
          <li>
            <strong>On-chain:</strong> Transaction data submitted to blockchain networks is publicly visible
          </li>
          <li>
            <strong>Legal Requirements:</strong> When required by law, regulation, or legal process
          </li>
          <li>
            <strong>Safety:</strong> To protect the rights, property, or safety of our users or the public
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Third-Party Services",
    body: (
      <>
        <p>Our Services integrate with third-party platforms including:</p>
        <ul>
          <li>
            <strong>{new Intl.ListFormat("en").format(STARKNET_WALLET_NAME_LIST)}</strong>: Starknet wallets you may
            link as your payout wallet. Linking one asks it to sign a single message; it signs none of your game actions
          </li>
          <li>
            <strong>Starknet / Ethereum</strong>: Public blockchain networks for on-chain game execution
          </li>
          <li>
            <strong>Discord</strong>: Sign-in, if you choose it
          </li>
          <li>
            <strong>Resend</strong>: Sends our emails
          </li>
        </ul>
        <p>These services have their own privacy policies. We encourage you to review them.</p>
      </>
    ),
  },
  {
    title: "Data Retention",
    body: (
      <p>
        We retain collected information for as long as necessary to provide our Services and fulfill the purposes
        described in this policy. On-chain data is permanent and cannot be deleted due to the immutable nature of
        blockchain technology. If you delete your account, we keep the address and public passkey data of your Realms
        wallet under an anonymous id, without your name or email.
      </p>
    ),
  },
  {
    title: "Security",
    body: (
      <p>
        We implement reasonable technical and organizational measures to protect information under our control. However,
        no system is perfectly secure. We cannot guarantee the absolute security of your information.
      </p>
    ),
  },
  {
    title: "Your Rights",
    body: (
      <>
        <p>Depending on your jurisdiction, you may have the right to:</p>
        <ul>
          <li>Access the personal data we hold about you</li>
          <li>Request correction of inaccurate data</li>
          <li>Request deletion of your data (where technically feasible)</li>
          <li>Object to or restrict processing of your data</li>
          <li>Data portability</li>
        </ul>
        <p>
          Note that on-chain data cannot be modified or deleted due to blockchain immutability. To exercise your rights
          regarding off-chain data, contact us via Discord.
        </p>
        <p>
          You can delete your Realms account yourself, in Settings.{" "}
          <Link to={ACCOUNT_DELETION_PAGE} className="text-app-accent underline">
            {words.accountDeletion.page}
          </Link>{" "}
          says what is deleted and what stays.
        </p>
      </>
    ),
  },
  {
    title: "Cookies and Tracking",
    body: (
      <>
        <p>We use minimal cookies and local storage necessary for the functioning of our Services, including:</p>
        <ul>
          <li>Session and wallet connection state</li>
          <li>
            Your device key, made in your browser. It signs your game actions for your Realms account, and only its
            public half leaves your browser. Realms approves each new device before it can play.
          </li>
          <li>Theme and display preferences</li>
        </ul>
        <p>We do not use third-party advertising cookies or cross-site tracking.</p>
      </>
    ),
  },
  {
    title: "Children",
    body: (
      <p>
        Our Services are not directed to individuals under 18. We do not knowingly collect personal information from
        children. If you believe a child has provided us with personal information, please contact us.
      </p>
    ),
  },
  {
    title: "Changes to This Policy",
    body: (
      <p>
        We may update this Privacy Policy from time to time. We will notify users of material changes by updating the
        "Last updated" date and posting the revised policy on this page.
      </p>
    ),
  },
  {
    title: "Contact",
    body: (
      <>
        <p>For privacy-related questions or requests, reach us through:</p>
        {CONTACT}
      </>
    ),
  },
];

/** A typeface the app ships, with its licence text served beside the font file (public/fonts/SOURCE.md). */
const Typeface = ({ name, authors, licence }: { name: string; authors: string; licence: string }) => (
  <li>
    <strong>{name}</strong>, {authors}.{" "}
    <ExternalLink href={`/fonts/${licence}`}>SIL Open Font License 1.1</ExternalLink>
  </li>
);

const CREDITS: LegalSection[] = [
  {
    title: "Typefaces",
    body: (
      <ul>
        <Typeface
          name="Realms Titling"
          authors="The Realms Titling contributors, from Cinzel Decorative (Natanael Gama) and IM FELL English SC (Igino Marini)"
          licence="realms-titling-bold.OFL.txt"
        />
        <Typeface
          name="Realms Letterpress SC"
          authors="IM FELL English SC (Igino Marini) with its figures redrawn"
          licence="realms-letterpress-sc-regular.OFL.txt"
        />
        <Typeface name="Exo 2" authors="The Exo 2 Project Authors" licence="exo-2.OFL.txt" />
        <Typeface name="Cinzel" authors="The Cinzel Project Authors" licence="cinzel.OFL.txt" />
      </ul>
    ),
  },
  {
    title: "Paintings and art",
    body: (
      <ul>
        <li>The landscapes, key art, portraits and icons: the Realms brand kit, BibliothecaDAO.</li>
        <li>The ages' paintings: the Realms lore, Realms · The Lost Ages, and art made for the app in its style.</li>
      </ul>
    ),
  },
];

const BulletList = ({ lines }: { lines: readonly string[] }) => (
  <ul>
    {lines.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);

/** The public page the app stores link to for account deletion: how, then what goes and what stays, as Settings says. */
const ACCOUNT_DELETION: LegalSection[] = [
  {
    title: words.accountDeletion.stepsTitle,
    body: (
      <>
        <p>{words.accountDeletion.intro}</p>
        <ol className="list-decimal space-y-1 pl-5">
          {words.accountDeletion.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p>
          <Link to={DELETE_ACCOUNT_PATH} className="text-app-accent underline">
            {words.accountDeletion.openSettings}
          </Link>
        </p>
        <p>{words.accountDeletion.cannotSignIn}</p>
        {CONTACT}
      </>
    ),
  },
  { title: words.accountDeletion.goesTitle, body: <BulletList lines={words.accountDeletion.goes} /> },
  { title: words.accountDeletion.staysTitle, body: <BulletList lines={words.accountDeletion.stays} /> },
];

export const AccountDeletionPage = () => (
  <LegalPage title={words.accountDeletion.page} updated="Dec 2026" sections={ACCOUNT_DELETION} />
);

const PREREGISTERED_SEASON = words.seasonNamed(PREREGISTRATION.season);

const PREREGISTRATION_RULES: LegalSection[] = [
  {
    title: "Who can enter",
    body: (
      <p>
        Any player can enter, with an old or a new Realms account. You do not need to buy anything. The{" "}
        <Link to={SHELL_ROUTE_PATHS.terms} className="text-app-accent underline">
          {words.footer.terms}
        </Link>{" "}
        apply: you must be at least 18. No country is excluded beyond what those terms say.
      </p>
    ),
  },
  {
    title: "How to pre-register",
    body: (
      <p>
        Sign in on Play before {PREREGISTERED_SEASON} opens, then pick your Aspect and Order. You can change them until
        the season opens. We keep the time you first pre-registered.
      </p>
    ),
  },
  {
    title: "How to earn a ticket",
    body: <p>Play {PREREGISTERED_SEASON} and finish at least 3 of the first 4 daily quests. This earns 1 ticket.</p>,
  },
  {
    title: "Friends",
    body: (
      <p>
        Share your invite link. You earn 1 more ticket for each friend who joins through it and also finishes 3 of the
        first 4 daily quests. The link counts only for an account in its first 7 days. You can earn up to 10 tickets
        from friends.
      </p>
    ),
  },
  {
    title: "One account per person",
    body: (
      <p>
        Each person can enter with one account. Before the draw we check the list by hand. We compare the email address,
        browser and device of each account to find several accounts of one person, and we remove the extra accounts and
        their tickets.
      </p>
    ),
  },
  {
    title: "Prize levels",
    body: (
      <>
        <p>A level opens when that many players earn a ticket. Each open level adds its prizes to the draw.</p>
        <BulletList
          lines={PREREGISTRATION.levels.map(
            ({ players, prizes }) => `${words.preseason.level(players)}: ${prizes.map(prizeText).join(", ")}`,
          )}
        />
      </>
    ),
  },
  {
    title: "The draw",
    body: (
      <p>
        We draw the winners by hand, 1 to 2 days after the first 72 hours of {PREREGISTERED_SEASON}. Each person can win
        one prize.
      </p>
    ),
  },
  {
    title: "Winners",
    body: (
      <p>
        We tell each winner with a message in the game, and we post the winners on Discord. In-game prizes are sent to
        the winner's account. The winner of the Realms NFT has 14 days to answer. If they do not answer, a reserve is
        drawn.
      </p>
    ),
  },
  {
    title: "Questions",
    body: (
      <>
        <p>If you think we removed an account by mistake, write to us:</p>
        {CONTACT}
      </>
    ),
  },
  {
    title: "Data we keep",
    body: (
      <p>
        To check entries we use the time you pre-registered, your daily quests, the friends who joined through your
        link, and your email address, browser and device.
      </p>
    ),
  },
];

export const PreregistrationRulesPage = () => (
  <LegalPage
    title={words.preseason.rulesTitle(PREREGISTRATION.season)}
    updated="Dec 2026"
    sections={PREREGISTRATION_RULES}
  />
);

export const TermsPage = () => <LegalPage title={words.footer.terms} updated="Nov 2026" sections={TERMS} />;

export const PrivacyPage = () => <LegalPage title={words.footer.privacy} updated="Dec 2026" sections={PRIVACY} />;

export const CreditsPage = () => <LegalPage title={words.footer.credits} updated="Oct 2026" sections={CREDITS} />;
