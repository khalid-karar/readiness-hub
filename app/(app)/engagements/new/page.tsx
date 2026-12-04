import { asc, ne } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { listFrameworks } from '@/lib/queries';
import { vendorOptions } from '@/lib/services/engagement-plan';
import { Card } from '@/components/ui';
import EngagementWizard from '@/components/EngagementWizard';

export default async function NewEngagement({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [clients, frameworks, options] = await Promise.all([
    getDb().select({ id: schema.clients.id, name: schema.clients.name, shortCode: schema.clients.shortCode }).from(schema.clients)
      .where(ne(schema.clients.status, 'ARCHIVED')).orderBy(asc(schema.clients.name)),
    listFrameworks(), vendorOptions(),
  ]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-semibold text-navy">Start a new engagement</h1>
      <p className="text-sm text-slate-600">Four short steps. At the end you see the finish date the plan gives you and can lock it as the promise to the client.</p>
      <Card><EngagementWizard clients={clients} frameworks={frameworks.map((f) => ({ id: f.id, name: f.name }))} options={options} preselectedClientId={sp.client} /></Card>
    </div>
  );
}
