import { AudioCategory } from "../types";

export const FRONTIER_SOUNDS = {
  "ui.click": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/ui/click-1.mp3", volume: 0.86 },
      { url: "/sound/frontier/ui/click-2.mp3", volume: 0.92 },
    ],
  },
  "ui.levelup": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/ui/levelup-1.mp3", volume: 1.22 }] },
  "ui.tx_fail": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/ui/tx-fail-1.mp3", volume: 0.8305 }] },
  "ui.modal_open": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/modal-open-1.mp3", volume: 0.44 }],
  },
  "ui.modal_close": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/modal-close-1.mp3", volume: 0.4 }],
  },
  "ui.msg_send": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/ui/msg-send-1.mp3", volume: 0.3832 }] },
  "ui.msg_receive": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/msg-receive-1.mp3", volume: 0.51 }],
  },
  "ui.hex_select": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/ui/hex-select-1.mp3", volume: 0.52 },
      { url: "/sound/frontier/ui/hex-select-2.mp3", volume: 0.52 },
      { url: "/sound/frontier/ui/hex-select-3.mp3", volume: 0.54 },
    ],
  },
  "ui.hex_enemy": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/ui/hex-enemy-1.mp3", volume: 0.42 },
      { url: "/sound/frontier/ui/hex-enemy-2.mp3", volume: 0.4 },
      { url: "/sound/frontier/ui/hex-enemy-3.mp3", volume: 0.46 },
    ],
  },
  "ui.build_place": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/ui/build-place-1.mp3", volume: 0.9976 }],
  },
  "ui.toggle_on": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/ui/toggle-on-1.mp3", volume: 0.98 },
      { url: "/sound/frontier/ui/toggle-on-2.mp3", volume: 0.9 },
    ],
  },
  "building.construct.farm": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-farm-1.mp3", volume: 0.7336 }],
  },
  "building.construct.barracks": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-barracks-1.mp3", volume: 0.55 }],
  },
  "building.construct.archer_range": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-archer-range-1.mp3", volume: 0.7328 }],
  },
  "building.construct.storehouse": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-storehouse-1.mp3", volume: 0.7413 }],
  },
  "building.construct.military": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-military-1.mp3", volume: 0.6144 }],
  },
  "building.construct.finish": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-finish-1.mp3", volume: 1.12 }],
  },
  "resource.collect.wheat": {
    category: AudioCategory.RESOURCE,
    files: [{ url: "/sound/frontier/resource/collect-wheat-1.mp3", volume: 0.45 }],
  },
  "combat.victory": {
    category: AudioCategory.COMBAT,
    files: [{ url: "/sound/frontier/combat/victory-1.mp3", volume: 2.18 }],
  },
  "combat.defeat": {
    category: AudioCategory.COMBAT,
    files: [{ url: "/sound/frontier/combat/defeat-1.mp3", volume: 1.99 }],
  },
  "unit.march": { category: AudioCategory.COMBAT, files: [{ url: "/sound/frontier/unit/march-1.mp3", volume: 1.4 }] },
  "unit.drum": { category: AudioCategory.COMBAT, files: [{ url: "/sound/frontier/unit/drum-1.mp3", volume: 1.2209 }] },
  "relic.chest": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/relic/chest-1.mp3", volume: 0.71 },
      { url: "/sound/frontier/relic/chest-2.mp3", volume: 0.72 },
      { url: "/sound/frontier/relic/chest-3.mp3", volume: 0.72 },
    ],
  },
  "ui.tab": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/ui/tab-1.mp3", volume: 0.56 },
      { url: "/sound/frontier/ui/tab-2.mp3", volume: 0.96 },
    ],
  },
  "oath.sworn": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/oath/sworn-1.mp3", volume: 0.7 }] },
  "oath.reroll": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/oath/reroll-1.mp3", volume: 0.72 }] },
  "oath.discard": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/oath/discard-1.mp3", volume: 1.1 }] },
  "quest.progress": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/quest/progress-1.mp3", volume: 0.91 }],
  },
  "bane.begins": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/bane/begins-1.mp3", volume: 1.25 }] },
  "day.new": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/day/new-1.mp3", volume: 1.03 }] },
  "research.unlock": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/research/unlock-1.mp3", volume: 0.89 }],
  },
  "spire.enter": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/spire/enter-1.mp3", volume: 0.62 }] },
  "army.transfer": {
    category: AudioCategory.COMBAT,
    files: [{ url: "/sound/frontier/unit/drum-1.mp3", volume: 1.2209 }],
  },
  "army.refill": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/army/refill-1.mp3", volume: 0.6651 }] },
  "army.delete": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/army/delete-1.mp3", volume: 0.5936 }] },
  "deep.guard": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/deep/guard-1.mp3", volume: 0.81 }] },
  "news.headline": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/news/headline-1.mp3", volume: 0.98 }],
  },
  "tutorial.step": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/tutorial/step-1.mp3", volume: 0.7 }] },
  "ui.select": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/select-1.mp3", volume: 0.8633970947242624 }],
  },
  "ui.deselect": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/deselect-1.mp3", volume: 0.3610688666958939 }],
  },
  "ui.cancel": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/deselect-1.mp3", volume: 0.3610688666958939 }],
  },
  "aspect.triumph": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/news/headline-1.mp3", volume: 0.98 }],
  },
  "map.layer.down": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/map/layer-down-1.mp3", volume: 0.6288988461483633 }],
  },
  "map.layer.up": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/map/layer-up-1.mp3", volume: 0.6280630609789901 }],
  },
  "site.use.shrine": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/site/use-shrine-1.mp3", volume: 0.855 }],
  },
  "site.use.well": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/site/use-well-1.mp3", volume: 0.6508 }],
  },
  "deep.withdraw": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/deep/withdraw-1.mp3", volume: 0.8117100169837221 }],
  },
  "combat.draw": {
    category: AudioCategory.COMBAT,
    files: [{ url: "/sound/frontier/combat/draw-1.mp3", volume: 0.8880435424585059 }],
  },
  "realm.raided": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/realm/raided-1.mp3", volume: 0.9484169744907809 }],
  },
  "day.ending": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/day/ending-1.mp3", volume: 0.9979616468647488 }],
  },
  "day.ended": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/day/ended-1.mp3", volume: 0.8926888059412516 }],
  },
  "season.ends": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/season/ends-1.mp3", volume: 0.9971333885943238 }],
  },
  "bane.broken": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/bane/broken-1.mp3", volume: 0.88267939140726 }],
  },
  "building.tap": {
    category: AudioCategory.BUILDING,
    files: [
      { url: "/sound/frontier/building/tap-1.mp3", volume: 0.7789053484645957 },
      { url: "/sound/frontier/building/tap-2.mp3", volume: 0.5745866540980287 },
    ],
  },
  "weather.thunder.strike": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-strike-1.mp3", volume: 0.706757499066285 },
      { url: "/sound/frontier/weather/thunder-strike-2.mp3", volume: 0.7447 },
      { url: "/sound/frontier/weather/thunder-strike-3.mp3", volume: 0.7455 },
    ],
  },
  "weather.thunder.roll": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-roll-1.mp3", volume: 0.39727854847641775 },
      { url: "/sound/frontier/weather/thunder-roll-2.mp3", volume: 0.3980190092642748 },
      { url: "/sound/frontier/weather/thunder-roll-3.mp3", volume: 0.3974824522366535 },
    ],
  },
  "weather.thunder.deep_strike": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-deep-strike-1.mp3", volume: 0.7447 },
      { url: "/sound/frontier/weather/thunder-deep-strike-2.mp3", volume: 0.7404 },
      { url: "/sound/frontier/weather/thunder-deep-strike-3.mp3", volume: 0.7438 },
    ],
  },
  "weather.thunder.deep_roll": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-deep-roll-1.mp3", volume: 0.3974931777456176 },
      { url: "/sound/frontier/weather/thunder-deep-roll-2.mp3", volume: 0.4173 },
      { url: "/sound/frontier/weather/thunder-deep-roll-3.mp3", volume: 0.4183 },
      { url: "/sound/frontier/weather/thunder-deep-roll-4.mp3", volume: 0.4183 },
    ],
  },
  "unit.movement.scout.battlecry": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-battlecry-1.mp3", volume: 0.49926055017371856 },
      { url: "/sound/frontier/unit/movement-knight-battlecry-2.mp3", volume: 0.5028132712814892 },
    ],
  },
  "season.victory": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/season/victory-1.mp3", volume: 0.9907300558724172 }],
  },
  "building.keep": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/keep-1.mp3", volume: 0.5769032889930994 }],
  },
  "voice.knight.select": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-select-aye-mlord-1.mp3", volume: 0.7085108351059342 },
      { url: "/sound/frontier/voice/knight-select-knights-at-your-serv-1.mp3", volume: 0.7064787248544055 },
      { url: "/sound/frontier/voice/knight-select-yes-sire-1.mp3", volume: 0.7239575193903885 },
      { url: "/sound/frontier/voice/knight-select-on-your-order-1.mp3", volume: 0.7090232752281821 },
      { url: "/sound/frontier/voice/knight-select-your-command-mlord-1.mp3", volume: 0.7066847351864859 },
    ],
  },
  "voice.knight.move": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-move-march-1.mp3", volume: 0.7074444762787895 },
      { url: "/sound/frontier/voice/knight-move-moving-sire-1.mp3", volume: 0.706943894543721 },
      { url: "/sound/frontier/voice/knight-move-double-time-1.mp3", volume: 0.7070912766810067 },
      { url: "/sound/frontier/voice/knight-move-knights-moving-1.mp3", volume: 0.7065446384335038 },
      { url: "/sound/frontier/voice/knight-move-forward-men-1.mp3", volume: 0.7120660826119808 },
    ],
  },
  "unit.movement.knight.move": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-move-1.mp3", volume: 0.634629491244737 },
      { url: "/sound/frontier/unit/movement-knight-move-2.mp3", volume: 0.5011606396536477 },
    ],
  },
  "voice.knight.explore": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-explore-knights-into-the-mis-1.mp3", volume: 0.7031259089412136 },
      { url: "/sound/frontier/voice/knight-explore-swords-ready-1.mp3", volume: 0.7092414166719971 },
      { url: "/sound/frontier/voice/knight-explore-well-investigate-mlo-1.mp3", volume: 0.7100549062234023 },
      { url: "/sound/frontier/voice/knight-explore-eyes-sharp-men-1.mp3", volume: 0.7066338372429802 },
    ],
  },
  "voice.knight.attack": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-attack-charge-1.mp3", volume: 0.7078817487160287 },
      { url: "/sound/frontier/voice/knight-attack-shields-up-swords-re-1.mp3", volume: 0.7054453411302802 },
      { url: "/sound/frontier/voice/knight-attack-cut-them-down-1.mp3", volume: 0.7066188146429528 },
      { url: "/sound/frontier/voice/knight-attack-for-the-realm-1.mp3", volume: 0.7016783955718695 },
    ],
  },
  "unit.movement.knight.attack": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-attack-1.mp3", volume: 0.8354196418776255 },
      { url: "/sound/frontier/unit/movement-knight-attack-2.mp3", volume: 0.9471285409648756 },
    ],
  },
  "voice.archer.select": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/archer-select-yes-mlord-1.mp3", volume: 0.7068232126956726 },
      { url: "/sound/frontier/voice/archer-select-archers-ready-1.mp3", volume: 0.7049306324178597 },
      { url: "/sound/frontier/voice/archer-select-give-us-a-target-sir-1.mp3", volume: 0.708732208826016 },
      { url: "/sound/frontier/voice/archer-select-whats-the-target-1.mp3", volume: 0.7081549894032455 },
      { url: "/sound/frontier/voice/archer-select-bows-strung-sire-1.mp3", volume: 0.710791175873367 },
    ],
  },
  "voice.archer.move": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/archer-move-moving-mlord-1.mp3", volume: 0.7043238000552192 },
      { url: "/sound/frontier/voice/archer-move-move-into-position-1.mp3", volume: 0.7088149599105852 },
      { url: "/sound/frontier/voice/archer-move-move-and-be-ready-1.mp3", volume: 0.7064924965325625 },
      { url: "/sound/frontier/voice/archer-move-archers-moving-sire-1.mp3", volume: 0.7052187935139834 },
      { url: "/sound/frontier/voice/archer-move-on-the-move-1.mp3", volume: 0.7047697622451299 },
    ],
  },
  "unit.movement.archer.move": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-archer-move-1.mp3", volume: 1 },
      { url: "/sound/frontier/unit/movement-archer-move-2.mp3", volume: 1 },
    ],
  },
  "voice.archer.explore": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/archer-explore-well-see-whats-there-1.mp3", volume: 0.6999037586590827 },
      { url: "/sound/frontier/voice/archer-explore-aye-into-the-mist-1.mp3", volume: 0.7081966636356289 },
      { url: "/sound/frontier/voice/archer-explore-archers-be-ready-1.mp3", volume: 0.7081135683763026 },
      { url: "/sound/frontier/voice/archer-explore-eyes-on-the-treeline-1.mp3", volume: 0.7052911153790836 },
    ],
  },
  "voice.archer.attack": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/archer-attack-fire-at-will-1.mp3", volume: 0.7121702522384336 },
      { url: "/sound/frontier/voice/archer-attack-ready-fire-1.mp3", volume: 0.7021545297777593 },
      { url: "/sound/frontier/voice/archer-attack-light-them-up-1.mp3", volume: 0.7079543483770662 },
      { url: "/sound/frontier/voice/archer-attack-loose-1.mp3", volume: 0.7046397890078442 },
    ],
  },
  "unit.movement.archer.attack": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-archer-attack-1.mp3", volume: 0.7989 },
      { url: "/sound/frontier/unit/movement-archer-attack-2.mp3", volume: 0.8175 },
    ],
  },
  "voice.scout.select": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-select-ready-mlord-1.mp3", volume: 0.7055592043076248 },
      { url: "/sound/frontier/voice/scout-select-horses-saddled-1.mp3", volume: 0.7116933394779122 },
      { url: "/sound/frontier/voice/scout-select-the-mist-awaits-sire-1.mp3", volume: 0.7086291566059801 },
      { url: "/sound/frontier/voice/scout-select-send-us-first-1.mp3", volume: 0.7022902732381439 },
    ],
  },
  "voice.scout.move": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-move-hyah-1.mp3", volume: 0.7057741572895604 },
      { url: "/sound/frontier/voice/scout-move-scouting-sire-1.mp3", volume: 0.702079982325466 },
      { url: "/sound/frontier/voice/scout-move-on-it-mlord-1.mp3", volume: 0.7042535815982017 },
    ],
  },
  "unit.movement.scout.move": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-scout-move-1.mp3", volume: 0.7778283541896488 },
      { url: "/sound/frontier/unit/movement-scout-move-2.mp3", volume: 0.7081936904052256 },
    ],
  },
  "voice.scout.explore": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-explore-scouting-sire-1.mp3", volume: 0.7089544145234202 },
      { url: "/sound/frontier/voice/scout-explore-yes-mlord-1.mp3", volume: 0.7057725587339484 },
      { url: "/sound/frontier/voice/scout-explore-aye-well-see-1.mp3", volume: 0.7084264168197123 },
      { url: "/sound/frontier/voice/scout-explore-scouts-move-quickly-1.mp3", volume: 0.7065323389048147 },
      { url: "/sound/frontier/voice/scout-explore-lets-see-what-the-mi-1.mp3", volume: 0.7022961919030908 },
    ],
  },
  "voice.scout.attack": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-attack-charge-1.mp3", volume: 0.7064894813094762 },
      { url: "/sound/frontier/voice/scout-attack-ride-now-1.mp3", volume: 0.7084255206122905 },
      { url: "/sound/frontier/voice/scout-attack-run-them-down-1.mp3", volume: 0.7089035365845894 },
      { url: "/sound/frontier/voice/scout-attack-at-the-gallop-1.mp3", volume: 0.7045863228883238 },
    ],
  },
  "unit.movement.scout.attack": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-scout-attack-1.mp3", volume: 0.5650732833254962 },
      { url: "/sound/frontier/unit/movement-scout-attack-2.mp3", volume: 0.579182536076642 },
    ],
  },
  "unit.movement.knight.battlecry": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-battlecry-1.mp3", volume: 0.49926055017371856 },
      { url: "/sound/frontier/unit/movement-knight-battlecry-2.mp3", volume: 0.5028132712814892 },
    ],
  },
  "resource.collect.deep_crystal": {
    category: AudioCategory.RESOURCE,
    files: [{ url: "/sound/frontier/resource/collect-essence-1.mp3", volume: 0.56 }],
  },
} as const;
