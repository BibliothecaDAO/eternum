import { useEffect, useState } from "react";

import "./more-below.css";

export const useMarksMoreBelow = () => {
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!body) return;
    const mark = () =>
      body.toggleAttribute("data-more-below", body.scrollTop + body.clientHeight < body.scrollHeight - 1);
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mark);
    const watch = () => [body, ...body.children].forEach((element) => resized?.observe(element));
    const changed = new MutationObserver(() => {
      watch();
      mark();
    });
    watch();
    mark();
    changed.observe(body, { childList: true, subtree: true });
    body.addEventListener("scroll", mark, { passive: true });
    return () => {
      resized?.disconnect();
      changed.disconnect();
      body.removeEventListener("scroll", mark);
    };
  }, [body]);
  return setBody;
};
