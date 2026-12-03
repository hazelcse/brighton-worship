import { redirect } from "next/navigation";

/**
 * A person's access used to be a page of its own; since 1 Dec 2026 it opens as a dropdown under
 * their row in Manage permissions. Old links land there with their row open.
 */
export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/team/permissions?open=${encodeURIComponent(id)}`);
}
