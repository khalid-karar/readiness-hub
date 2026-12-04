import { requireAdmin } from '@/lib/session';
import { getClientBySlug, getEngagementFor } from '@/lib/queries';
import { Flash } from '@/components/ui';
import Overview from './_parts/Overview';
import Tracker, { type SP } from './_parts/Tracker';
import Settings from './_parts/Settings';
import PlanTab from './_parts/Plan';
import StartTab from './_parts/Start';

export default async function EngagementPage({ params, searchParams }: { params: Promise<{ slug: string; eid: string }>; searchParams: Promise<SP> }) {
  await requireAdmin();
  const { slug, eid } = await params;
  const sp = await searchParams;
  const client = await getClientBySlug(slug);
  const engagement = await getEngagementFor(client.id, eid);
  const tab = typeof sp.tab === 'string' ? sp.tab : 'overview';
  if (tab === 'tracker') return <Tracker slug={slug} client={client} engagement={engagement} sp={sp} />;
  if (tab === 'plan') return <PlanTab slug={slug} engagementId={engagement.id} flash={typeof sp.flash === 'string' ? sp.flash : undefined} />;
  if (tab === 'start') return <StartTab slug={slug} engagement={engagement} flash={typeof sp.flash === 'string' ? sp.flash : undefined} />;
  if (tab === 'settings') return <Settings engagement={engagement} returnTo={`/c/${slug}/e/${eid}?tab=settings`} />;
  return <><Flash message={typeof sp.flash === 'string' ? sp.flash : undefined} /><Overview slug={slug} engagement={engagement} /></>;
}
