import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SessionLoader } from "@/components/session-loader";
import { requireUser } from "@/lib/auth";
import { loadWorkbench, sessionAccess } from "@/lib/sessions";
import { CustomSheetEditor } from "@/components/sessions/custom-sheet-editor";
import { WidePage } from "@/components/wide-page";

export const metadata: Metadata = { title: "Customise songsheet · Brighton Worship" };

const UUID = /^[0-9a-f-]{36}$/i;

async function EditorView({ params }: { params: Promise<{ id: string; itemId: string }> }) {
  const user = await requireUser();
  const { id, itemId } = await params;
  if (!UUID.test(id) || !UUID.test(itemId)) notFound();
  const loaded = await loadWorkbench(id, user.id, { withRevision: true });
  if (!loaded) notFound();
  const access = await sessionAccess(user, { id, roster_session_id: loaded.rosterSessionId, owner_id: loaded.ownerId, status: loaded.workbench.status });
  // Only the worship leaders who edit the session customise its songsheets.
  if (!access.canEdit) notFound();
  const plan = loaded.workbench.revision?.plan ?? loaded.workbench.plan;
  return (
    <>
      {/* As wide as the session editor, so the songsheets and the new one sit side by side (see LAYOUT.md). */}
      <WidePage />
      <CustomSheetEditor sessionId={id} itemId={itemId} plan={plan} personal={Boolean(loaded.workbench.personal)} lockedBy={loaded.workbench.lockedBy?.name ?? null} />
    </>
  );
}

export default function CustomSheetPage({ params }: { params: Promise<{ id: string; itemId: string }> }) {
  return (
    <Suspense fallback={<SessionLoader label="Loading the songsheet" className="py-24" />}>
      <EditorView params={params} />
    </Suspense>
  );
}
