export const FIGHT_PLACES = "[data-kit-sheet], [data-foe-block]";

const IN_A_FIGHT_PLACE = (selector) =>
  `[...document.querySelectorAll("${FIGHT_PLACES}")].flatMap((place) => [...place.querySelectorAll("${selector}")])`;

const SAID = `(node) => node.getAttribute("aria-label") || node.textContent.trim()`;

export const ATTACK_KEY = `${IN_A_FIGHT_PLACE("button")}.find((button) => (${SAID})(button) === "Attack")`;

export const OFFERED_FIGHT = `(() => {
  const attack = ${ATTACK_KEY};
  return {
    attacks: Boolean(attack),
    canAttack: Boolean(attack && !attack.disabled),
    sides: ${IN_A_FIGHT_PLACE("[data-fight-side]")}.map(${SAID}),
  };
})()`;

export const FIGHT_OFFERED = `JSON.stringify(${OFFERED_FIGHT})`;
