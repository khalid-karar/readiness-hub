import Link from 'next/link';
import { requireAdmin } from '@/lib/session';
import { Card } from '@/components/ui';
import ImportForm from '@/components/ImportForm';

export default async function ImportPage() {
  await requireAdmin();
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center gap-3"><Link href="/frameworks" className="text-sm underline">← Frameworks</Link><h1 className="text-xl font-semibold text-navy">Import a framework</h1></div>
      <Card>
        <p className="mb-3 text-sm text-slate-600">Use a workbook with the same sheets and headers as the KSIA tracker: <em>Master Readiness Tracker</em>, <em>External Certificates</em> and <em>Screenshots &amp; Evidence</em>. Preview first; re-importing the same code updates in place and never duplicates.</p>
        <ImportForm />
      </Card>
    </div>
  );
}
