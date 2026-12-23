import { sharedWords } from "./table";

const FACTION = sharedWords.faction;

const ALERT_GROUPS = {
  attacks: "Attacks",
  day: "Your day",
  rewards: "Rewards",
  chat: "Chat",
} as const;

const ALERT_SETTINGS = {
  "guard-attacked": "Guard under attack",
  "guard-fell": "Guard defeated",
  "aspect-site-attacked": `${FACTION.one} site attacked`,
  "site-lost": `${FACTION.one} site lost`,
  "day-open": "New day opens",
  "army-rested": "Army stamina full",
  "site-vulnerable": "Site ready to take",
  deliveries: "Deliveries arriving",
  "season-results": "Season results",
  "direct-message": "Direct messages",
  mention: "Chat mentions",
} as const;

const ANOTHER_PLAYER = "Another player";

const ALERT_PUSHES = {
  guardAttacked: (site: string, attacks: number) => ({
    title: "Your guard is under attack",
    line:
      attacks > 1
        ? `Your troops held ${site} against ${attacks} attacks.`
        : `Your troops held ${site} against an attack.`,
  }),
  guardFell: (site: string) => ({ title: "Your guard fell", line: `Your troops at ${site} were defeated.` }),
  aspectSiteAttacked: (site: string) => ({
    title: `${site} is under attack`,
    line: `Send troops to help your ${FACTION.one} defend it.`,
  }),
  siteLost: (site: string, aspect: string) => ({
    title: `${site} was lost`,
    line: `${aspect} took ${site} from your ${FACTION.one}.`,
  }),
  armyRested: (armies: number) => ({
    title: armies > 1 ? "Your armies are rested" : "Your army is rested",
    line: "Stamina is full and ready to move.",
  }),
  siteVulnerable: (site: string) => ({
    title: `${site} can be taken`,
    line: "Your army is strong enough to capture it today.",
  }),
  directMessage: (player: string | undefined) => ({
    title: `Message from ${player ?? ANOTHER_PLAYER}`,
    line: "Open chat to read it.",
  }),
  mention: (player: string | undefined) => ({
    title: `${player ?? ANOTHER_PLAYER} mentioned you`,
    line: "Open chat to reply.",
  }),
  walletRecovery: {
    title: "Realms wallet recovery started",
    line: "A new passkey takes over in 7 days. Open Realms to cancel with your current passkey.",
  },
  walletRecovered: {
    title: "Realms wallet recovery finished",
    line: "A new passkey now opens your Realms wallet. Your old one no longer works. Not you? Contact us.",
  },
  walletBackupStarted: {
    title: "Realms backup wallet taking control",
    line: "Your backup wallet takes control in 7 days. Open Realms to remove it with your passkey.",
  },
} as const;

const ALERT_CARDS = {
  guardAttacked: { kicker: "Your guard", title: "Guard under attack" },
  guardAttackedLine: (site: string, attacks: number) =>
    attacks > 1 ? `Your guard at ${site} was attacked ${attacks} times.` : `Your guard at ${site} is under attack.`,
  guardFell: { kicker: "Your guard" },
  aspectSiteAttacked: { kicker: `${FACTION.one} site`, title: "Site under attack" },
  aspectSiteAttackedLine: (site: string) => `${site} is under attack. Help defend it.`,
  notice: { refused: "Blocked", done: "Done", warning: "Warning", news: "Notice" },
} as const;

export const ALERT_WORDS = {
  groups: ALERT_GROUPS,
  settings: ALERT_SETTINGS,
  pushes: ALERT_PUSHES,
  cards: ALERT_CARDS,
} as const;
