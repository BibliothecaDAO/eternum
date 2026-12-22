/** What a link puts in the history entry of a page it opens from a list: the list's address. */
type OpenedFrom = { from: string };

/** The state that marks the opened page as opened from this list. */
export const openedFrom = (here: { pathname: string; search: string }): OpenedFrom => ({
  from: `${here.pathname}${here.search}`,
});
