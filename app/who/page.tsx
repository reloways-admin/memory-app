import { redirect } from "next/navigation";

/**
 * "Who's in the photo?" is now the step "Don't match" on Faces to confirm (app/faces): old links
 * (and someone's page with ?person=) lead there.
 */
export default async function WhoPage({ searchParams }: { searchParams: Promise<{ person?: string }> }) {
  const { person } = await searchParams;
  redirect(`/faces?step=match${person && /^[a-z0-9]+$/.test(person) ? `&person=${person}` : ""}`);
}
