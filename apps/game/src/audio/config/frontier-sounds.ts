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
  "ui.tx_fail": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/ui/tx-fail-1.mp3", volume: 0.831 }] },
  "ui.modal_open": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/modal-open-1.mp3", volume: 0.44 }],
  },
  "ui.modal_close": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/modal-close-1.mp3", volume: 0.4 }],
  },
  "ui.msg_send": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/ui/msg-send-1.mp3", volume: 0.383 }] },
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
    files: [{ url: "/sound/frontier/ui/build-place-1.mp3", volume: 0.998 }],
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
    files: [{ url: "/sound/frontier/building/construct-farm-1.mp3", volume: 0.734 }],
  },
  "building.construct.barracks": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-barracks-1.mp3", volume: 0.55 }],
  },
  "building.construct.archer_range": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-archer-range-1.mp3", volume: 0.733 }],
  },
  "building.construct.storehouse": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-storehouse-1.mp3", volume: 0.741 }],
  },
  "building.construct.military": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/construct-military-1.mp3", volume: 0.614 }],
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
  "unit.drum": { category: AudioCategory.COMBAT, files: [{ url: "/sound/frontier/unit/drum-1.mp3", volume: 1.221 }] },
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
    files: [{ url: "/sound/frontier/unit/drum-1.mp3", volume: 1.221 }],
  },
  "army.refill": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/army/refill-1.mp3", volume: 0.665 }] },
  "army.delete": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/army/delete-1.mp3", volume: 0.594 }] },
  "deep.guard": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/deep/guard-1.mp3", volume: 0.81 }] },
  "news.headline": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/news/headline-1.mp3", volume: 0.98 }],
  },
  "tutorial.step": { category: AudioCategory.UI, files: [{ url: "/sound/frontier/tutorial/step-1.mp3", volume: 0.7 }] },
  "ui.select": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/select-1.mp3", volume: 0.863 }],
  },
  "ui.deselect": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/ui/deselect-1.mp3", volume: 0.361 }],
  },
  "map.layer.down": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/map/layer-down-1.mp3", volume: 0.629 }],
  },
  "map.layer.up": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/map/layer-up-1.mp3", volume: 0.628 }],
  },
  "site.use.shrine": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/site/use-shrine-1.mp3", volume: 0.855 }],
  },
  "site.use.well": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/site/use-well-1.mp3", volume: 0.651 }],
  },
  "deep.withdraw": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/deep/withdraw-1.mp3", volume: 0.812 }],
  },
  "combat.draw": {
    category: AudioCategory.COMBAT,
    files: [{ url: "/sound/frontier/combat/draw-1.mp3", volume: 0.888 }],
  },
  "realm.raided": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/realm/raided-1.mp3", volume: 0.948 }],
  },
  "day.ending": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/day/ending-1.mp3", volume: 0.998 }],
  },
  "day.ended": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/day/ended-1.mp3", volume: 0.893 }],
  },
  "season.ends": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/season/ends-1.mp3", volume: 0.997 }],
  },
  "bane.broken": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/bane/broken-1.mp3", volume: 0.883 }],
  },
  "building.tap": {
    category: AudioCategory.BUILDING,
    files: [
      { url: "/sound/frontier/building/tap-1.mp3", volume: 0.779 },
      { url: "/sound/frontier/building/tap-2.mp3", volume: 0.575 },
    ],
  },
  "weather.thunder.strike": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-strike-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/weather/thunder-strike-2.mp3", volume: 0.745 },
      { url: "/sound/frontier/weather/thunder-strike-3.mp3", volume: 0.746 },
    ],
  },
  "weather.thunder.roll": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-roll-1.mp3", volume: 0.397 },
      { url: "/sound/frontier/weather/thunder-roll-2.mp3", volume: 0.398 },
      { url: "/sound/frontier/weather/thunder-roll-3.mp3", volume: 0.397 },
    ],
  },
  "weather.thunder.deep_strike": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-deep-strike-1.mp3", volume: 0.745 },
      { url: "/sound/frontier/weather/thunder-deep-strike-2.mp3", volume: 0.74 },
      { url: "/sound/frontier/weather/thunder-deep-strike-3.mp3", volume: 0.744 },
    ],
  },
  "weather.thunder.deep_roll": {
    category: "weather",
    files: [
      { url: "/sound/frontier/weather/thunder-deep-roll-1.mp3", volume: 0.397 },
      { url: "/sound/frontier/weather/thunder-deep-roll-2.mp3", volume: 0.417 },
      { url: "/sound/frontier/weather/thunder-deep-roll-3.mp3", volume: 0.418 },
      { url: "/sound/frontier/weather/thunder-deep-roll-4.mp3", volume: 0.418 },
    ],
  },
  "unit.movement.scout.battlecry": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-battlecry-1.mp3", volume: 0.499 },
      { url: "/sound/frontier/unit/movement-knight-battlecry-2.mp3", volume: 0.503 },
    ],
  },
  "season.victory": {
    category: AudioCategory.UI,
    files: [{ url: "/sound/frontier/season/victory-1.mp3", volume: 0.991 }],
  },
  "building.keep": {
    category: AudioCategory.BUILDING,
    files: [{ url: "/sound/frontier/building/keep-1.mp3", volume: 0.577 }],
  },
  "voice.knight.select": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-select-aye-mlord-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/knight-select-knights-at-your-serv-1.mp3", volume: 0.706 },
      { url: "/sound/frontier/voice/knight-select-yes-sire-1.mp3", volume: 0.724 },
      { url: "/sound/frontier/voice/knight-select-on-your-order-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/knight-select-your-command-mlord-1.mp3", volume: 0.707 },
    ],
  },
  "voice.knight.move": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-move-march-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/voice/knight-move-moving-sire-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/voice/knight-move-double-time-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/voice/knight-move-knights-moving-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/voice/knight-move-forward-men-1.mp3", volume: 0.712 },
    ],
  },
  "unit.movement.knight.move": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-move-1.mp3", volume: 0.635 },
      { url: "/sound/frontier/unit/movement-knight-move-2.mp3", volume: 0.501 },
    ],
  },
  "voice.knight.explore": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-explore-knights-into-the-mis-1.mp3", volume: 0.703 },
      { url: "/sound/frontier/voice/knight-explore-swords-ready-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/knight-explore-well-investigate-mlo-1.mp3", volume: 0.71 },
      { url: "/sound/frontier/voice/knight-explore-eyes-sharp-men-1.mp3", volume: 0.707 },
    ],
  },
  "voice.knight.attack": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/knight-attack-charge-1.mp3", volume: 0.708 },
      { url: "/sound/frontier/voice/knight-attack-shields-up-swords-re-1.mp3", volume: 0.705 },
      { url: "/sound/frontier/voice/knight-attack-cut-them-down-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/voice/knight-attack-for-the-realm-1.mp3", volume: 0.702 },
    ],
  },
  "unit.movement.knight.attack": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-attack-1.mp3", volume: 0.835 },
      { url: "/sound/frontier/unit/movement-knight-attack-2.mp3", volume: 0.947 },
    ],
  },
  "voice.archer.select": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/archer-select-yes-mlord-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/voice/archer-select-archers-ready-1.mp3", volume: 0.705 },
      { url: "/sound/frontier/voice/archer-select-give-us-a-target-sir-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/archer-select-whats-the-target-1.mp3", volume: 0.708 },
      { url: "/sound/frontier/voice/archer-select-bows-strung-sire-1.mp3", volume: 0.711 },
    ],
  },
  "voice.archer.move": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/archer-move-moving-mlord-1.mp3", volume: 0.704 },
      { url: "/sound/frontier/voice/archer-move-move-into-position-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/archer-move-move-and-be-ready-1.mp3", volume: 0.706 },
      { url: "/sound/frontier/voice/archer-move-archers-moving-sire-1.mp3", volume: 0.705 },
      { url: "/sound/frontier/voice/archer-move-on-the-move-1.mp3", volume: 0.705 },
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
      { url: "/sound/frontier/voice/archer-explore-well-see-whats-there-1.mp3", volume: 0.7 },
      { url: "/sound/frontier/voice/archer-explore-aye-into-the-mist-1.mp3", volume: 0.708 },
      { url: "/sound/frontier/voice/archer-explore-archers-be-ready-1.mp3", volume: 0.708 },
      { url: "/sound/frontier/voice/archer-explore-eyes-on-the-treeline-1.mp3", volume: 0.705 },
    ],
  },
  "voice.archer.attack": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/archer-attack-fire-at-will-1.mp3", volume: 0.712 },
      { url: "/sound/frontier/voice/archer-attack-ready-fire-1.mp3", volume: 0.702 },
      { url: "/sound/frontier/voice/archer-attack-light-them-up-1.mp3", volume: 0.708 },
      { url: "/sound/frontier/voice/archer-attack-loose-1.mp3", volume: 0.705 },
    ],
  },
  "unit.movement.archer.attack": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-archer-attack-1.mp3", volume: 0.799 },
      { url: "/sound/frontier/unit/movement-archer-attack-2.mp3", volume: 0.818 },
    ],
  },
  "voice.scout.select": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-select-ready-mlord-1.mp3", volume: 0.706 },
      { url: "/sound/frontier/voice/scout-select-horses-saddled-1.mp3", volume: 0.712 },
      { url: "/sound/frontier/voice/scout-select-the-mist-awaits-sire-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/scout-select-send-us-first-1.mp3", volume: 0.702 },
    ],
  },
  "voice.scout.move": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-move-hyah-1.mp3", volume: 0.706 },
      { url: "/sound/frontier/voice/scout-move-scouting-sire-1.mp3", volume: 0.702 },
      { url: "/sound/frontier/voice/scout-move-on-it-mlord-1.mp3", volume: 0.704 },
    ],
  },
  "unit.movement.scout.move": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-scout-move-1.mp3", volume: 0.778 },
      { url: "/sound/frontier/unit/movement-scout-move-2.mp3", volume: 0.708 },
    ],
  },
  "voice.scout.explore": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-explore-scouting-sire-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/scout-explore-yes-mlord-1.mp3", volume: 0.706 },
      { url: "/sound/frontier/voice/scout-explore-aye-well-see-1.mp3", volume: 0.708 },
      { url: "/sound/frontier/voice/scout-explore-scouts-move-quickly-1.mp3", volume: 0.707 },
      { url: "/sound/frontier/voice/scout-explore-lets-see-what-the-mi-1.mp3", volume: 0.702 },
    ],
  },
  "voice.scout.attack": {
    category: AudioCategory.UI,
    files: [
      { url: "/sound/frontier/voice/scout-attack-charge-1.mp3", volume: 0.706 },
      { url: "/sound/frontier/voice/scout-attack-ride-now-1.mp3", volume: 0.708 },
      { url: "/sound/frontier/voice/scout-attack-run-them-down-1.mp3", volume: 0.709 },
      { url: "/sound/frontier/voice/scout-attack-at-the-gallop-1.mp3", volume: 0.705 },
    ],
  },
  "unit.movement.scout.attack": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-scout-attack-1.mp3", volume: 0.565 },
      { url: "/sound/frontier/unit/movement-scout-attack-2.mp3", volume: 0.579 },
    ],
  },
  "unit.movement.knight.battlecry": {
    category: AudioCategory.COMBAT,
    files: [
      { url: "/sound/frontier/unit/movement-knight-battlecry-1.mp3", volume: 0.499 },
      { url: "/sound/frontier/unit/movement-knight-battlecry-2.mp3", volume: 0.503 },
    ],
  },
  "resource.collect.deep_crystal": {
    category: AudioCategory.RESOURCE,
    files: [{ url: "/sound/frontier/resource/collect-essence-1.mp3", volume: 0.56 }],
  },
} as const;
