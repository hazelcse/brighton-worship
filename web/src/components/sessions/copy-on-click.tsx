"use client";

import type { PlanCopy } from "@/components/sessions/plan-text";

/** Copy formatted (bold, underline, indents, links, red) where the paste takes it, plain text elsewhere. */
export async function copyPlan({ text, html }: PlanCopy): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
    await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
  } else await navigator.clipboard.writeText(text);
}
