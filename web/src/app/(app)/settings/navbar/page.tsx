import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { BottomNavPicker } from "@/components/bottom-nav-picker";
import { BOTTOM_NAV_MAX, bottomNavPages } from "@/lib/nav";
import { navPagesForUser } from "@/lib/nav-server";
import { SettingsSubpage, card } from "@/components/settings/settings-subpage";
import { setBottomNav } from "../actions";

export const metadata: Metadata = { title: "Mobile Navbar · Brighton Serving" };

async function Navbar() {
  const user = await requireUser("any");
  const { data: profile } = await createAdminClient().from("profiles").select("bottom_nav").eq("id", user.id).maybeSingle();
  const pages = navPagesForUser(user);
  const bar = bottomNavPages(pages, profile?.bottom_nav as string[] | null, user.isLead).map((p) => p.href);
  return (
    <section className={card}>
      {user.viewingAsPerson ? (
        <p className="text-sm text-muted">Developers can&apos;t change someone else&apos;s settings.</p>
      ) : (
        <BottomNavPicker pages={pages} initial={bar} action={setBottomNav} />
      )}
    </section>
  );
}

export default function NavbarPage() {
  return (
    <SettingsSubpage
      title="Mobile Navbar"
      intro={`On a phone, the bar along the bottom of the screen holds up to ${BOTTOM_NAV_MAX} pages of your choice, the Pages button (your other pages) and your profile. Choose which pages.`}
    >
      <Navbar />
    </SettingsSubpage>
  );
}
