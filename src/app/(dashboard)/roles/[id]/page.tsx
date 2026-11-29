import { redirect } from 'next/navigation';

export default async function RoleDetailRedirectPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  redirect(`/settings/roles/${resolvedParams.id}`);
}
