import { redirect } from "next/navigation";

/** Old link: a permission group now opens on Manage permissions, in place of the Users section. */
export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/team/permissions?group=${encodeURIComponent(id)}`);
}
