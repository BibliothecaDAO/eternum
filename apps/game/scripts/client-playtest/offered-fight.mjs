export const FIGHT_PLACES = "[data-kit-sheet]";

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

export const visibleFightCounts = (ours, theirs) => `(() => {
  const sheet = document.querySelector("[data-kit-sheet]")?.getBoundingClientRect();
  return ['${ours}', '${theirs}'].flatMap((selector,index) => {
    const count = document.querySelector(selector + " [data-count]");
    const box = count?.getBoundingClientRect();
    const forecast = document.querySelector('[data-fight-side="' + (index === 0 ? "ours" : "theirs") + '"]');
    if (!box || !sheet || !forecast?.getAttribute("aria-label")?.includes(" " + count.textContent + " → ")) return [];
    const visible = box.width > 0 && box.top >= 0 && box.left >= 0 && box.right <= innerWidth &&
      (box.bottom <= sheet.top || box.right <= sheet.left || box.left >= sheet.right);
    return visible ? [count.textContent] : [];
  });
})()`;
