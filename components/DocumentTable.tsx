import Link from 'next/link';
import { fmtDate, formatBytes } from '@/lib/ui';

export type DocRow = { id: string; title: string; category: string | null; status: string; updatedAt: Date; clientName?: string; clientCode?: string; slug: string; fileName: string | null; sizeBytes: number | null; versionNo: number | null; versionId: string | null };

export default function DocumentTable({ rows, selected }: { rows: DocRow[]; selected?: string }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-slate-500">No documents match.</p>;
  return (
    <table className="w-full text-sm">
      <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1.5">Title</th><th>Client</th><th>Category</th><th>Status</th><th>Version</th><th>Updated</th><th /></tr></thead>
      <tbody>
        {rows.map((d) => (
          <tr key={d.id} className={`border-b border-slate-100 hover:bg-slate-50 ${selected === d.id ? 'bg-amber-50' : ''}`}>
            <td className="py-1.5 pr-2"><Link className="hover:underline" dir="auto" href={`/c/${d.slug}/documents?doc=${d.id}`}>{d.title}</Link><div className="text-xs text-slate-400" dir="auto">{d.fileName}</div></td>
            <td>{d.clientCode && <span className="rounded bg-navy px-1.5 text-[10px] text-white">{d.clientCode}</span>}</td>
            <td className="text-slate-600">{d.category}</td>
            <td className="text-xs">{d.status.toLowerCase().replace('_', ' ')}</td>
            <td className="text-xs text-slate-500">{d.versionNo ? `v${d.versionNo} · ${formatBytes(d.sizeBytes ?? 0)}` : ''}</td>
            <td className="text-xs text-slate-500">{fmtDate(d.updatedAt)}</td>
            <td>{d.versionId && <a className="text-xs underline" href={`/api/files/${d.versionId}`} target="_blank" rel="noreferrer">Open</a>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
