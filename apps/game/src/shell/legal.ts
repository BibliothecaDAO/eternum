import { originalMessage } from "@bibliothecadao/types";
import { APP_HOST, DOCS_ADDRESS } from "@/config/app-address";
import { words } from "@/ui/design-system/kit/words";
import { STARKNET_WALLET_NAME_LIST } from "@/ui/modules/identity/starknet-wallets";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "@realms-world/value-ledger/payout-wallet";

import { communityPlace } from "./community";
import type { LegalPage } from "./legal-pages";
import { ageOf } from "./play/ages";
import { PREREGISTRATION } from "./play/preregistration-prizes";
import { preregistrationSections } from "./play/preregistration-rules";
import { ACCOUNT_DELETION_PAGE, DELETE_ACCOUNT_PATH } from "./profile/settings-route";

export type LegalLine = readonly (string | { bold: string } | { link: string; href: string })[];

export type LegalBlock = { line: LegalLine } | { list: readonly LegalLine[] } | { steps: readonly LegalLine[] };

export interface LegalSection {
  title: string;
  blocks: readonly LegalBlock[];
}

interface LegalText {
  title: string;
  updated: string;
  sections: readonly LegalSection[];
}

const DISCORD = communityPlace("Discord").href;
const GITHUB = communityPlace("GitHub").href;
const DOCS_HOST = new URL(DOCS_ADDRESS).host;
const FRONTIER = ageOf("frontier").name;
const WALLET_CHANGE_HOURS = PAYOUT_WALLET_CHANGE_SECONDS / 3600;

const CONTACT: LegalBlock = {
  list: [
    ["Discord: ", { link: DISCORD.replace("https://", ""), href: DISCORD }],
    ["GitHub: ", { link: GITHUB.replace("https://", ""), href: GITHUB }],
  ],
};

const TERMS: readonly LegalSection[] = [
  {
    title: "Acceptance of Terms",
    blocks: [
      {
        line: [
          `By accessing or using Realms, the game at ${APP_HOST} with its guides at ${DOCS_HOST}, and its associated services, games, and smart contracts (collectively, the "Services"), you agree to be bound by these Terms of Service ("Terms"). The Services are operated by BibliothecaDAO and its contributors.`,
        ],
      },
      { line: ["If you do not agree to these Terms, do not use the Services."] },
    ],
  },
  {
    title: "Eligibility",
    blocks: [
      {
        list: [
          ["You must be at least 18 years of age to use the Services."],
          [
            "You must not be located in, or a resident of, any jurisdiction where access to blockchain-based services or digital assets is prohibited.",
          ],
          ["You are responsible for ensuring compliance with all applicable laws in your jurisdiction."],
        ],
      },
    ],
  },
  {
    title: "Description of Services",
    blocks: [
      { line: ["Realms provides a web app to play on-chain games. The Services include:"] },
      {
        list: [
          ["The games, their seasons, results and leaderboards"],
          ["Your Realms account: sign-in, your player name, your devices and chat"],
          ["$LORDS entries, chests and prizes, paid to the payout wallet you link"],
          [`The game guides at ${DOCS_HOST}`],
        ],
      },
    ],
  },
  {
    title: "Blockchain Interactions",
    blocks: [
      {
        line: [
          { bold: "Irreversibility." },
          " Transactions submitted to blockchain networks are irreversible. Once confirmed, they cannot be cancelled, reversed, or refunded. You are solely responsible for reviewing transaction details before confirming.",
        ],
      },
      {
        line: [
          { bold: "Gas Fees." },
          " Blockchain transactions require gas fees paid in the native token of the network (e.g., ETH on Ethereum, STRK on Starknet). These fees are paid to network validators, not to us.",
        ],
      },
      {
        line: [
          { bold: "Smart Contract Risk." },
          " The Services interact with smart contracts deployed on public blockchains. While these contracts are open-source and auditable, they may contain bugs or vulnerabilities. You interact with smart contracts at your own risk.",
        ],
      },
      {
        line: [
          { bold: "Wallet Security." },
          " You are responsible for maintaining the security of your wallet and private keys. We never have access to your private keys and cannot recover lost funds.",
        ],
      },
    ],
  },
  {
    title: "$LORDS Token and Digital Assets",
    blocks: [
      {
        line: [
          "$LORDS is a utility token used within the Realms ecosystem for game entry, marketplace transactions, governance, and staking. By using $LORDS or any digital assets through our Services:",
        ],
      },
      {
        list: [
          ["You acknowledge that digital assets are volatile and may lose value."],
          ["You understand that we do not guarantee the value, liquidity, or transferability of any digital asset."],
          [
            "You accept that game rewards, staking yields, and other incentives are subject to change based on protocol mechanics and DAO governance.",
          ],
        ],
      },
      {
        line: [
          { bold: "Payouts." },
          ` ${FRONTIER} payouts go to the payout wallet you link. Each payout is made only once its checks pass, so any payout may wait or be refused. A wallet's ${FRONTIER} payouts start ${WALLET_CHANGE_HOURS} hours after it is linked, your first wallet included. A wallet that replaces another, including one linked after unlinking, also waits ${WALLET_CHANGE_HOURS} hours from when its first ${FRONTIER} payout is requested. If no wallet is linked ${WALLET_CHANGE_HOURS} hours before a ${FRONTIER} season's claim deadline, its unpaid $LORDS return to the treasury.`,
        ],
      },
    ],
  },
  {
    title: "Game Rules and Fair Play",
    blocks: [
      { line: ["When participating in on-chain games you agree to:"] },
      {
        list: [
          ["Abide by the rules and mechanics of each game as defined by its smart contracts"],
          ["Not exploit bugs, vulnerabilities, or unintended behaviors for unfair advantage"],
          ["Report any discovered vulnerabilities through responsible disclosure to the development team"],
          ["Accept that game outcomes determined by on-chain execution are final"],
        ],
      },
      {
        line: [
          "AI agents used in games (e.g., Blitz) must operate within the parameters defined by each game's protocol. Use of agents that circumvent game rules may result in disqualification.",
        ],
      },
    ],
  },
  {
    title: "DAO Governance",
    blocks: [
      {
        line: [
          "BibliothecaDAO governs aspects of the Realms ecosystem through on-chain and off-chain voting. Participation in governance is voluntary. Governance decisions are executed according to the DAO's established processes and smart contract logic.",
        ],
      },
    ],
  },
  {
    title: "Intellectual Property",
    blocks: [
      {
        line: [
          "The Realms app's design, branding, and original content are the property of BibliothecaDAO and its contributors. Game source code is open-source and available under the respective licenses published in each game's repository.",
        ],
      },
      {
        line: [
          "Loot, Realms, and related NFT assets are community-owned. Ownership of NFTs grants you rights as defined by their respective smart contracts and community norms.",
        ],
      },
    ],
  },
  {
    title: "Prohibited Conduct",
    blocks: [
      { line: ["You agree not to:"] },
      {
        list: [
          ["Use the Services for money laundering, terrorist financing, or other illegal activities"],
          ["Attempt to interfere with, disrupt, or attack the Services or underlying smart contracts"],
          ["Impersonate other users, DAO members, or project contributors"],
          ["Scrape, harvest, or collect user data without authorization"],
          [
            "Use automated systems to manipulate game outcomes or governance votes outside of permitted agent frameworks",
          ],
        ],
      },
    ],
  },
  {
    title: "Disclaimers",
    blocks: [
      {
        line: [
          'THE SERVICES ARE PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS OR IMPLIED. WE DO NOT WARRANT THAT THE SERVICES WILL BE UNINTERRUPTED, ERROR-FREE, OR SECURE.',
        ],
      },
      {
        line: [
          "WE ARE NOT RESPONSIBLE FOR ANY LOSSES ARISING FROM BLOCKCHAIN NETWORK FAILURES, SMART CONTRACT BUGS, WALLET COMPROMISES, TOKEN PRICE FLUCTUATIONS, OR YOUR FAILURE TO SECURE YOUR PRIVATE KEYS.",
        ],
      },
    ],
  },
  {
    title: "Limitation of Liability",
    blocks: [
      {
        line: [
          "TO THE MAXIMUM EXTENT PERMITTED BY LAW, BIBLIOTHECADAO AND ITS CONTRIBUTORS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING FROM YOUR USE OF THE SERVICES, INCLUDING BUT NOT LIMITED TO LOSS OF FUNDS, DATA, OR PROFITS.",
        ],
      },
    ],
  },
  {
    title: "Indemnification",
    blocks: [
      {
        line: [
          "You agree to indemnify and hold harmless BibliothecaDAO and its contributors from any claims, damages, losses, or expenses arising from your use of the Services or violation of these Terms.",
        ],
      },
    ],
  },
  {
    title: "Modifications",
    blocks: [
      {
        line: [
          'We reserve the right to modify these Terms at any time. Material changes will be communicated by updating the "Last updated" date. Continued use of the Services after changes constitutes acceptance of the revised Terms.',
        ],
      },
    ],
  },
  {
    title: "Severability",
    blocks: [
      {
        line: [
          "If any provision of these Terms is found to be unenforceable, the remaining provisions shall continue in full force and effect.",
        ],
      },
    ],
  },
  { title: "Contact", blocks: [{ line: ["For questions about these Terms, reach us through:"] }, CONTACT] },
];

const PRIVACY: readonly LegalSection[] = [
  {
    title: "Introduction",
    blocks: [
      {
        line: [
          `Realms ("we," "us," or "our") is operated by BibliothecaDAO. This Privacy Policy explains how we collect, use, and protect information when you use the game at ${APP_HOST}, its guides at ${DOCS_HOST} and related services (collectively, the "Services").`,
        ],
      },
      {
        line: [
          "Our Services interact with public blockchain networks (primarily Starknet and Ethereum). On-chain transactions are public by design and are not covered by this policy.",
        ],
      },
    ],
  },
  {
    title: "Information We Collect",
    blocks: [
      { line: [{ bold: "Information you provide" }] },
      {
        list: [
          [
            "Your email address, from a sign-in code or from Discord; with Discord, also your Discord account's ID and username",
          ],
          ["The player name you choose"],
          ["The payout wallet address you link"],
          ["The chat messages you send"],
          ["Communications you send us (e.g., support requests via Discord)"],
        ],
      },
      { line: [{ bold: "Information collected automatically" }] },
      {
        list: [
          ["Your IP address and your browser's user agent, stored with each sign-in session"],
          [
            "Your IP address when you ask for a sign-in code by email, to limit how many codes one network can ask for in a day. We delete it when that day ends (UTC).",
          ],
          [
            "When a tap or a key press takes more than a second to answer: the button or the key, the page, the game command it sent, how long each step took, the part of the app that was busy and whether you use a touch screen. What you type in a field is never sent. The report does not name your account. We use it to find and fix slow buttons.",
          ],
          [
            "When you first leave or switch away from a game: whether it was drawn with WebGPU or WebGL and why, whether you play on a phone or a computer, how long it took to start, how many frames it drew, how many of them were slow and how long the longest took. The report does not name your account. We use it to make the game start faster and run more smoothly.",
          ],
        ],
      },
      { line: [{ bold: "Blockchain data" }] },
      {
        line: [
          "When you interact with on-chain games or contracts, your wallet address and transaction history are recorded on the public blockchain. This data is inherently public and immutable. We may index and display this data within our Services.",
        ],
      },
    ],
  },
  {
    title: "How We Use Your Information",
    blocks: [
      {
        list: [
          ["Provide, maintain, and improve our Services"],
          ["Display game data, leaderboards, and treasury information"],
          ["Detect and prevent fraud or abuse"],
          [
            "Find several accounts of one person before a prize draw, by comparing their email addresses, browsers and devices",
          ],
          ["Email you your sign-in codes, and a notice when your payout wallet changes"],
          ["Comply with legal obligations"],
        ],
      },
      {
        line: [
          "We may occasionally email you news about seasons you can play. Every such email has a link to stop them, and you can also ask us to stop them through the contacts below.",
        ],
      },
    ],
  },
  {
    title: "Information Sharing",
    blocks: [
      { line: ["We do not sell your personal information. We may share data in the following circumstances:"] },
      {
        list: [
          [
            { bold: "Service Providers:" },
            " Infrastructure providers that help us operate the Services, such as hosting and email delivery",
          ],
          [{ bold: "On-chain:" }, " Transaction data submitted to blockchain networks is publicly visible"],
          [{ bold: "Legal Requirements:" }, " When required by law, regulation, or legal process"],
          [{ bold: "Safety:" }, " To protect the rights, property, or safety of our users or the public"],
        ],
      },
    ],
  },
  {
    title: "Third-Party Services",
    blocks: [
      { line: ["Our Services integrate with third-party platforms including:"] },
      {
        list: [
          [
            { bold: new Intl.ListFormat("en").format(STARKNET_WALLET_NAME_LIST) },
            ": Starknet wallets you may link as your payout wallet. Linking one asks it to sign a single message; it signs none of your game actions",
          ],
          [{ bold: "Starknet / Ethereum" }, ": Public blockchain networks for on-chain game execution"],
          [{ bold: "Discord" }, ": Sign-in, if you choose it"],
          [{ bold: "Resend" }, ": Sends our emails"],
        ],
      },
      { line: ["These services have their own privacy policies. We encourage you to review them."] },
    ],
  },
  {
    title: "Data Retention",
    blocks: [
      {
        line: [
          "We retain collected information for as long as necessary to provide our Services and fulfill the purposes described in this policy. On-chain data is permanent and cannot be deleted due to the immutable nature of blockchain technology. If you delete your account, we keep the address and public passkey data of your Realms wallet under an anonymous id, without your name or email.",
        ],
      },
    ],
  },
  {
    title: "Security",
    blocks: [
      {
        line: [
          "We implement reasonable technical and organizational measures to protect information under our control. However, no system is perfectly secure. We cannot guarantee the absolute security of your information.",
        ],
      },
    ],
  },
  {
    title: "Your Rights",
    blocks: [
      { line: ["Depending on your jurisdiction, you may have the right to:"] },
      {
        list: [
          ["Access the personal data we hold about you"],
          ["Request correction of inaccurate data"],
          ["Request deletion of your data (where technically feasible)"],
          ["Object to or restrict processing of your data"],
          ["Data portability"],
        ],
      },
      {
        line: [
          "Note that on-chain data cannot be modified or deleted due to blockchain immutability. To exercise your rights regarding off-chain data, contact us via Discord.",
        ],
      },
      {
        line: [
          "You can delete your Realms account yourself, in Settings. ",
          {
            link: originalMessage("kit.ACCOUNT_DELETION.page"),
            href: ACCOUNT_DELETION_PAGE,
          },
          " says what is deleted and what stays.",
        ],
      },
    ],
  },
  {
    title: "Cookies and Tracking",
    blocks: [
      { line: ["We use minimal cookies and local storage necessary for the functioning of our Services, including:"] },
      {
        list: [
          ["Session and wallet connection state"],
          [
            "Your device key, made in your browser. It signs your game actions for your Realms account, and only its public half leaves your browser. Realms approves each new device before it can play.",
          ],
          ["Theme and display preferences"],
        ],
      },
      { line: ["We do not use third-party advertising cookies or cross-site tracking."] },
    ],
  },
  {
    title: "Children",
    blocks: [
      {
        line: [
          "Our Services are not directed to individuals under 18. We do not knowingly collect personal information from children. If you believe a child has provided us with personal information, please contact us.",
        ],
      },
    ],
  },
  {
    title: "Changes to This Policy",
    blocks: [
      {
        line: [
          'We may update this Privacy Policy from time to time. We will notify users of material changes by updating the "Last updated" date and posting the revised policy on this page.',
        ],
      },
    ],
  },
  { title: "Contact", blocks: [{ line: ["For privacy-related questions or requests, reach us through:"] }, CONTACT] },
];

const typeface = (name: string, authors: string, licence: string, label = "SIL Open Font License 1.1"): LegalLine => [
  { bold: name },
  `, ${authors}. `,
  { link: label, href: `/fonts/${licence}` },
];

const CREDITS: readonly LegalSection[] = [
  {
    title: "Music and sound",
    blocks: [{ line: ["Frontier music, ambience, voices and sound effects by KrumpyLumpkins."] }],
  },
  {
    title: "Typefaces",
    blocks: [
      {
        list: [
          typeface(
            "Realms Titling",
            "The Realms Titling contributors, from Cinzel Decorative (Natanael Gama) and IM FELL English SC (Igino Marini)",
            "realms-titling-bold.OFL.txt",
          ),
          typeface(
            "Realms Letterpress SC",
            "IM FELL English SC (Igino Marini) with its figures redrawn",
            "realms-letterpress-sc-regular.OFL.txt",
          ),
          typeface("Exo 2", "The Exo 2 Project Authors", "exo-2.OFL.txt"),
          typeface("Noto Sans CJK", "Adobe", "noto-sans-cjk.OFL.txt"),
          typeface(
            "DejaVu Sans symbols",
            "Bitstream and the DejaVu contributors",
            "dejavu.txt",
            "Bitstream Vera licence",
          ),
          typeface("Cinzel", "The Cinzel Project Authors", "cinzel.OFL.txt"),
        ],
      },
    ],
  },
  {
    title: "Paintings and art",
    blocks: [
      {
        list: [
          ["The landscapes, key art, portraits and icons: the Realms brand kit, BibliothecaDAO."],
          ["The ages' paintings: the Realms lore, Realms · The Lost Ages, and art made for the app in its style."],
        ],
      },
    ],
  },
];

const ACCOUNT_DELETION: readonly LegalSection[] = [
  {
    get title() {
      return words.accountDeletion.stepsTitle;
    },
    blocks: [
      {
        get line() {
          return [words.accountDeletion.intro];
        },
      },
      {
        get steps() {
          return words.accountDeletion.steps.map((step) => [step]);
        },
      },
      {
        line: [
          {
            get link() {
              return words.accountDeletion.openSettings;
            },
            href: DELETE_ACCOUNT_PATH,
          },
        ],
      },
      {
        get line() {
          return [words.accountDeletion.cannotSignIn];
        },
      },
      CONTACT,
    ],
  },
  {
    get title() {
      return words.accountDeletion.goesTitle;
    },
    blocks: [
      {
        get list() {
          return words.accountDeletion.goes.map((line) => [line]);
        },
      },
    ],
  },
  {
    get title() {
      return words.accountDeletion.staysTitle;
    },
    blocks: [
      {
        get list() {
          return words.accountDeletion.stays.map((line) => [line]);
        },
      },
    ],
  },
];

export const LEGAL_TEXTS: Readonly<Record<LegalPage, LegalText>> = {
  terms: {
    title: originalMessage("kit.FOOTER.terms"),
    updated: "Nov 2026",
    sections: TERMS,
  },
  privacy: {
    title: originalMessage("kit.FOOTER.privacy"),
    updated: "Dec 2026",
    sections: PRIVACY,
  },
  credits: {
    title: originalMessage("kit.FOOTER.credits"),
    updated: "Dec 2026",
    sections: CREDITS,
  },
  "account-delete": {
    get title() {
      return words.accountDeletion.page;
    },
    updated: "Dec 2026",
    sections: ACCOUNT_DELETION,
  },
  "preregistration-rules": {
    get title() {
      return words.preseason.rulesTitle(PREREGISTRATION.season);
    },
    updated: "Dec 2026",
    get sections() {
      return preregistrationSections();
    },
  },
};
