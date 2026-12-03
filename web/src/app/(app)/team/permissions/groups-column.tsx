"use client";

import { useRouter } from "next/navigation";

/**
 * The left column of Manage permissions. While a group is open on the right, clicking blank space
 * in this column (not a group card or the New permission group form) goes back to Users.
 */
export function GroupsColumn({ groupOpen, children }: { groupOpen: boolean; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <div
      className="space-y-8"
      onClick={(e) => {
        if (!groupOpen) return;
        if ((e.target as HTMLElement).closest("a, button, input, select, textarea, label, summary, details")) return;
        router.push("/team/permissions", { scroll: false });
      }}
    >
      {children}
    </div>
  );
}
