export const pageTop = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.top || "0") + pageTop(element.parentElement) : 0;

export const pageLeft = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.left || "0") + pageLeft(element.parentElement) : 0;

interface StoodAt {
  left: number;
  top: number;
  right: number;
  foot: number;
}

export const stoodAt = (part: HTMLElement): StoodAt => {
  const [left, top] = [pageLeft(part), pageTop(part)];
  return { left, top, right: left + parseFloat(part.style.width), foot: top + parseFloat(part.style.height) };
};

export const areApart = (one: StoodAt, other: StoodAt): boolean =>
  one.right <= other.left || other.right <= one.left || one.foot <= other.top || other.foot <= one.top;
