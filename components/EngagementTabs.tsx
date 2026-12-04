'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

export default function EngagementTabs({ base, engagementId }: { base: string; engagementId: string }) {
  const tab = useSearchParams().get('tab') ?? 'overview';
  const cls = (t: string) => `rounded-t-md px-3 py-1.5 text-sm ${tab === t ? 'bg-navy font-medium text-white' : 'text-slate-600 hover:bg-slate-100'}`;
  return (
    <nav className="flex gap-1" aria-label="Engagement sections">
      <Link href={`${base}?tab=overview`} className={cls('overview')}>Overview</Link>
      <Link href={`${base}?tab=tracker`} className={cls('tracker')}>Tracker</Link>
      <Link href={`${base}?tab=plan`} className={cls('plan')}>Plan</Link>
      <Link href={`${base}?tab=settings`} className={cls('settings')}>Settings</Link>
      <span className="ml-auto flex gap-3 text-sm">
        <Link href={`/report/${engagementId}`} className="text-slate-600 underline">Report</Link>
        <a href={`/api/export/${engagementId}`} className="text-slate-600 underline">Export XLSX</a>
      </span>
    </nav>
  );
}
