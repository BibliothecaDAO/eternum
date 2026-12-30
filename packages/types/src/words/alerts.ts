import { message, onLanguageChange } from "./language";
import { FACTION } from "./faction";
function makeAlertWords() {
  const ALERT_GROUPS = {
    attacks: message("alerts.ALERT_GROUPS.attacks"),
    day: message("alerts.ALERT_GROUPS.day"),
    rewards: message("alerts.ALERT_GROUPS.rewards"),
    chat: message("alerts.ALERT_GROUPS.chat"),
  } as const;
  const ALERT_SETTINGS = {
    "guard-attacked": message("alerts.ALERT_SETTINGS.guard-attacked"),
    "guard-fell": message("alerts.ALERT_SETTINGS.guard-fell"),
    "aspect-site-attacked": message("alerts.ALERT_SETTINGS.aspect-site-attacked", { FACTION_one: FACTION.one }),
    "site-lost": message("alerts.ALERT_SETTINGS.site-lost", { FACTION_one: FACTION.one }),
    "day-open": message("alerts.ALERT_SETTINGS.day-open"),
    "army-rested": message("alerts.ALERT_SETTINGS.army-rested"),
    "site-vulnerable": message("alerts.ALERT_SETTINGS.site-vulnerable"),
    deliveries: message("alerts.ALERT_SETTINGS.deliveries"),
    "season-results": message("alerts.ALERT_SETTINGS.season-results"),
    "direct-message": message("alerts.ALERT_SETTINGS.direct-message"),
    mention: message("alerts.ALERT_SETTINGS.mention"),
  } as const;
  const ANOTHER_PLAYER = message("alerts.ANOTHER_PLAYER");
  const ALERT_PUSHES = {
    guardAttacked: (site: string, attacks: number) => ({
      title: message("alerts.ALERT_PUSHES.guardAttacked.title"),
      line:
        attacks > 1
          ? message("alerts.ALERT_PUSHES.guardAttacked.line", { site, attacks })
          : message("alerts.ALERT_PUSHES.guardAttacked.line.2", { site }),
    }),
    guardFell: (site: string) => ({
      title: message("alerts.ALERT_PUSHES.guardFell.title"),
      line: message("alerts.ALERT_PUSHES.guardFell.line", { site }),
    }),
    aspectSiteAttacked: (site: string) => ({
      title: message("alerts.ALERT_PUSHES.aspectSiteAttacked.title", { site }),
      line: message("alerts.ALERT_PUSHES.aspectSiteAttacked.line", { FACTION_one: FACTION.one }),
    }),
    siteLost: (site: string, aspect: string) => ({
      title: message("alerts.ALERT_PUSHES.siteLost.title", { site }),
      line: message("alerts.ALERT_PUSHES.siteLost.line", { aspect, site, FACTION_one: FACTION.one }),
    }),
    armyRested: (armies: number) => ({
      title:
        armies > 1
          ? message("alerts.ALERT_PUSHES.armyRested.title")
          : message("alerts.ALERT_PUSHES.armyRested.title.2"),
      line: message("alerts.ALERT_PUSHES.armyRested.line"),
    }),
    siteVulnerable: (site: string) => ({
      title: message("alerts.ALERT_PUSHES.siteVulnerable.title", { site }),
      line: message("alerts.ALERT_PUSHES.siteVulnerable.line"),
    }),
    directMessage: (player: string | undefined) => ({
      title: message("alerts.ALERT_PUSHES.directMessage.title", { value: player ?? ANOTHER_PLAYER }),
      line: message("alerts.ALERT_PUSHES.directMessage.line"),
    }),
    mention: (player: string | undefined) => ({
      title: message("alerts.ALERT_PUSHES.mention.title", { value: player ?? ANOTHER_PLAYER }),
      line: message("alerts.ALERT_PUSHES.mention.line"),
    }),
    walletRecovery: {
      title: message("alerts.ALERT_PUSHES.walletRecovery.title"),
      line: message("alerts.ALERT_PUSHES.walletRecovery.line"),
    },
    walletRecovered: {
      title: message("alerts.ALERT_PUSHES.walletRecovered.title"),
      line: message("alerts.ALERT_PUSHES.walletRecovered.line"),
    },
    walletBackupStarted: {
      title: message("alerts.ALERT_PUSHES.walletBackupStarted.title"),
      line: message("alerts.ALERT_PUSHES.walletBackupStarted.line"),
    },
  } as const;
  const ALERT_CARDS = {
    guardAttacked: {
      kicker: message("alerts.ALERT_CARDS.guardAttacked.kicker"),
      title: message("alerts.ALERT_CARDS.guardAttacked.title"),
    },
    guardAttackedLine: (site: string, attacks: number) =>
      attacks > 1
        ? message("alerts.ALERT_CARDS.guardAttackedLine", { site, attacks })
        : message("alerts.ALERT_CARDS.guardAttackedLine.2", { site }),
    guardFell: { kicker: message("alerts.ALERT_CARDS.guardFell.kicker") },
    aspectSiteAttacked: {
      kicker: message("alerts.ALERT_CARDS.aspectSiteAttacked.kicker", { FACTION_one: FACTION.one }),
      title: message("alerts.ALERT_CARDS.aspectSiteAttacked.title"),
    },
    aspectSiteAttackedLine: (site: string) => message("alerts.ALERT_CARDS.aspectSiteAttackedLine", { site }),
    notice: {
      refused: message("alerts.ALERT_CARDS.notice.refused"),
      done: message("alerts.ALERT_CARDS.notice.done"),
      warning: message("alerts.ALERT_CARDS.notice.warning"),
      news: message("alerts.ALERT_CARDS.notice.news"),
    },
  } as const;
  const ALERT_WORDS = {
    groups: ALERT_GROUPS,
    settings: ALERT_SETTINGS,
    pushes: ALERT_PUSHES,
    cards: ALERT_CARDS,
  } as const;
  return ALERT_WORDS;
}
export let ALERT_WORDS = makeAlertWords();
onLanguageChange(() => {
  ALERT_WORDS = makeAlertWords();
});
