"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Put this in a page that should be wider than the 992px page area (see LAYOUT.md): the page
 * area in `app/(app)/layout.tsx` widens while it holds a visible `[data-wide-page]` element, or
 * spans the whole window (still with its side padding) for `[data-full-page]` (`<WidePage full />`).
 *
 * Next keeps pages you've left in the document, hidden (cacheComponents), so a plain attribute
 * would keep every later page wide. The attribute is in the server HTML (wide from the first
 * paint), removed when React hides the page (its effects are cleaned up) and added back when
 * it shows again.
 */
export function WidePage({ full = false }: { full?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const attr = full ? "data-full-page" : "data-wide-page";
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.setAttribute(attr, "");
    return () => el.removeAttribute(attr);
  }, [attr]);
  return <span ref={ref} {...{ [attr]: "" }} hidden />;
}
